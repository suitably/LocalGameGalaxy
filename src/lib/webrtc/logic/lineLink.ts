/**
 * Host and phone over a connection that already exists [ID: LIB-WEBRTC-LINE-LINK] (ADR-0014)
 *
 * `WebRTCHostManager` and its phones speak lines of JSON. Normally each phone gets its own data
 * channel, negotiated over a tracker. When the devices are connected already (the star of a party
 * room), the same lines travel over that connection instead and no tracker is involved. There is
 * no channel whose opening and closing tells who is there, so both sides say it:
 *
 * - The phone sends `client_probe` until the host answers `host_hello`, then `identify`.
 * - A host that starts (page reload) sends `host_hello` to everyone; its phones identify again.
 * - Whoever leaves sends `bye`. A side that vanished without it is noticed by the heartbeat.
 */
import { HEARTBEAT_CHECK_MS, isPeerStale, pongFor } from '../heartbeat';
import type { DataPeer } from '../hostManagerTypes';
import { decodeNdjsonChunk, type WireMessage } from '../trackerProtocol';
import { classifyClientMessage, isHostHelloFor } from './messageRouting';
import { clientProbe, hostHello, identifyMessage, type ClientIdentity } from './wireMessages';

/** Connection id in `identify`: this kind of link negotiates nothing, so there is no real one. */
const LINK_CONNECTION_ID = 'link';
const BYE = JSON.stringify({ type: 'bye' });

/** The host's end: one connection to many phones, addressed by the ids of that connection. */
export interface HostLineLink {
  onLine(listener: (linkPeerId: string, line: string) => void): () => void;
  /** A phone's connection is gone. */
  onGone(listener: (linkPeerId: string) => void): () => void;
  /** False if the connection refused the line (too large, send buffer full). */
  sendLine(linkPeerId: string, line: string): boolean;
  /** Bytes still waiting on the connection to this phone. */
  bufferedAmount(linkPeerId: string): number;
  broadcastLine(line: string): void;
  /** The device behind a connection as the connection itself knows it, not as the phone claims. */
  deviceIdOf(linkPeerId: string): string | undefined;
}

/** The phone's end: a connection to the host. */
export interface ClientLineLink {
  onLine(listener: (line: string) => void): () => void;
  /** False if the connection refused the line (too large, send buffer full). */
  sendLine(line: string): boolean;
}

/** What the host does with the phones of a link (`WebRTCHostManager` implements these). */
export interface LinkedPhoneHandlers {
  partyId: string;
  /** A phone identified itself: adds it and returns the manager's id for it. */
  addPeer: (peer: DataPeer) => string;
  /** A line of a phone that was added. */
  receive: (peerId: string, line: string) => void;
  removePeer: (peerId: string) => void;
}

/** Serves the phones on `link`; the returned function says `bye` to them and stops. */
export function serveLinkedPhones(link: HostLineLink, handlers: LinkedPhoneHandlers): () => void {
  /** Manager peer id of each identified phone, by link peer id. */
  const phones = new Map<string, string>();
  const hello = JSON.stringify(hostHello(handlers.partyId));

  const drop = (linkPeerId: string) => {
    const peerId = phones.get(linkPeerId);
    if (peerId === undefined) return;
    phones.delete(linkPeerId);
    handlers.removePeer(peerId);
  };

  const add = (linkPeerId: string): string => {
    const peer: DataPeer = {
      get connected() {
        return phones.has(linkPeerId);
      },
      get bufferSize() {
        return link.bufferedAmount(linkPeerId);
      },
      send: (line) => {
        if (!link.sendLine(linkPeerId, line)) throw new Error('The connection refused the line');
      },
      // The manager lets go of the phone (silent, or it came in over another connection). Only
      // this pairing ends; the connection belongs to the room.
      destroy: () => {
        if (phones.delete(linkPeerId)) link.sendLine(linkPeerId, BYE);
      },
    };
    phones.set(linkPeerId, '');
    const peerId = handlers.addPeer(peer);
    phones.set(linkPeerId, peerId);
    return peerId;
  };

  const stopLines = link.onLine((linkPeerId, line) => {
    for (const message of decodeNdjsonChunk(line)) {
      if (message.type === 'bye') {
        drop(linkPeerId);
      } else if (message.type === 'client_probe') {
        if (message.partyId !== handlers.partyId) continue;
        drop(linkPeerId); // a phone that searches again starts over (page reload)
        link.sendLine(linkPeerId, hello);
      } else if (message.type === 'identify') {
        const peerId = phones.get(linkPeerId) ?? add(linkPeerId);
        const deviceId = link.deviceIdOf(linkPeerId) ?? message.deviceId;
        handlers.receive(peerId, JSON.stringify({ ...message, deviceId }));
      } else {
        const peerId = phones.get(linkPeerId);
        if (peerId === undefined) link.sendLine(linkPeerId, hello);
        else handlers.receive(peerId, JSON.stringify(message));
      }
    }
  });
  const stopGone = link.onGone(drop);
  link.broadcastLine(hello);

  return () => {
    stopLines();
    stopGone();
    for (const linkPeerId of [...phones.keys()]) {
      drop(linkPeerId);
      link.sendLine(linkPeerId, BYE);
    }
  };
}

export interface LinkedHostHandlers {
  partyId: string;
  getIdentity: () => ClientIdentity | undefined;
  /** The host took this phone. */
  onConnected: () => void;
  /** The host left or went silent; the search goes on by itself. */
  onLost: () => void;
  onAppMessage: (message: WireMessage) => void;
}

export interface LinkedHost {
  /** False when the host has not taken this phone (yet) or the connection refused the message. */
  send(data: unknown): boolean;
  /** Tells the host a changed profile. */
  resendIdentity(): void;
  /** Says `bye` and ends the search; no callback is called any more. */
  stop(): void;
}

/** The phone's side: finds the host on `link` and stays with it until `stop()`. */
export function connectLinkedHost(link: ClientLineLink, handlers: LinkedHostHandlers): LinkedHost {
  let connected = false;
  let lastHeardAt = 0;

  const sendJson = (message: unknown) => link.sendLine(JSON.stringify(message));
  const probe = () => sendJson(clientProbe(handlers.partyId, handlers.getIdentity()));
  const identify = () => {
    const identity = handlers.getIdentity();
    if (identity) sendJson(identifyMessage(identity, LINK_CONNECTION_ID));
  };
  const lost = () => {
    if (!connected) return;
    connected = false;
    handlers.onLost();
  };

  const stopLines = link.onLine((line) => {
    for (const message of decodeNdjsonChunk(line)) {
      lastHeardAt = Date.now();
      if (isHostHelloFor(message, handlers.partyId)) {
        identify();
        if (connected) continue; // the host page reloaded and asks again
        connected = true;
        handlers.onConnected();
      } else if (message.type === 'bye') {
        lost();
      } else if (connected) {
        const routed = classifyClientMessage(message, LINK_CONNECTION_ID);
        if (routed.kind === 'ping') sendJson(pongFor({ type: 'ping', t: routed.t }));
        else if (routed.kind === 'app') handlers.onAppMessage(routed.msg);
      }
    }
  });
  const timer = setInterval(() => {
    if (connected && isPeerStale(lastHeardAt, Date.now())) lost();
    if (!connected) probe();
  }, HEARTBEAT_CHECK_MS);
  probe();

  return {
    send(data) {
      return connected && sendJson(data);
    },
    resendIdentity() {
      if (connected) identify();
    },
    stop() {
      stopLines();
      clearInterval(timer);
      if (connected) link.sendLine(BYE);
      connected = false;
    },
  };
}

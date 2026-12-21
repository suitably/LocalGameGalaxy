/**
 * A connected participant adds a player for the host [ID: LOGIC-PARTY-QR-RELAY] (ADR-0014)
 *
 * For a host without a camera, or out of reach: the participant's phone shows a fresh offer of
 * the host as QR code, scans the new player's answer code and passes it to the host. Offer and
 * answer travel over the room transport on channel `qrjoin_<roomId>`, addressed with `to`:
 *
 *   participant → host: `offer-request`        host → participant: `offer`
 *   participant → host: `answer` (scanned text) host → participant: `result`
 *
 * The participant is trusted like every player who has the room key (ADR-0014, Security).
 */
import type { RoomTransport } from '../../room-game';
import type { QrHandshake } from './qrJoin';

/** `accepted`: the connection attempt started; the guest counts once its channel is open. */
export type ScanResult = 'accepted' | 'not-an-answer' | 'refused';

type RelayMessage =
  | { kind: 'offer-request'; from: string; to: string; reqId: string }
  | { kind: 'offer'; from: string; to: string; reqId: string; offer: QrHandshake | null }
  | { kind: 'answer'; from: string; to: string; reqId: string; text: string }
  | { kind: 'result'; from: string; to: string; reqId: string; result: ScanResult };

const KINDS = ['offer-request', 'offer', 'answer', 'result'];

const relayChannel = (roomId: string) => `qrjoin_${roomId}`;

/** The message if it is a relay message for `selfId`, else null. */
function forMe(msg: unknown, selfId: string): RelayMessage | null {
  if (typeof msg !== 'object' || msg === null) return null;
  const m = msg as Partial<RelayMessage>;
  const ok =
    typeof m.kind === 'string' &&
    KINDS.includes(m.kind) &&
    m.to === selfId &&
    typeof m.from === 'string' &&
    typeof m.reqId === 'string';
  return ok ? (m as RelayMessage) : null;
}

export interface RelayHost {
  /** A fresh offer that is not the one on the host's own screen, or null. */
  createRelayOffer(): Promise<QrHandshake | null>;
  acceptScan(text: string): Promise<ScanResult>;
}

/** Host side: answers offer requests and takes relayed answer codes. Returns stop. */
export function servePartyQrRelay(
  roomId: string,
  selfId: string,
  host: RelayHost,
  transport: RoomTransport,
): () => void {
  const channel = relayChannel(roomId);
  return transport.subscribe(channel, (raw) => {
    const msg = forMe(raw, selfId);
    if (!msg) return;
    const reply = { from: selfId, to: msg.from, reqId: msg.reqId };
    if (msg.kind === 'offer-request') {
      void host
        .createRelayOffer()
        .then((offer) => transport.publish(channel, { kind: 'offer', ...reply, offer }));
    } else if (msg.kind === 'answer' && typeof msg.text === 'string') {
      void host
        .acceptScan(msg.text)
        .then((result) => transport.publish(channel, { kind: 'result', ...reply, result }));
    }
  });
}

/** How long the participant waits for the host's reply. */
const REPLY_TIMEOUT_MS = 8000;

export interface RelayClient {
  /** Asks the host for a fresh offer; null if the host does not answer or cannot make one. */
  requestOffer(): Promise<QrHandshake | null>;
  /** Passes a scanned answer code to the host. */
  sendAnswer(text: string): Promise<ScanResult>;
  stop(): void;
}

/** Participant side. `hostId` is read per request, because the room's host can change. */
export function createPartyQrRelayClient(
  roomId: string,
  selfId: string,
  hostId: () => string | null,
  transport: RoomTransport,
  newId: () => string,
): RelayClient {
  const channel = relayChannel(roomId);
  const waiting = new Map<string, (msg: RelayMessage) => void>();
  const stop = transport.subscribe(channel, (raw) => {
    const msg = forMe(raw, selfId);
    if (!msg) return;
    waiting.get(msg.reqId)?.(msg);
  });

  const ask = (
    build: (base: { from: string; to: string; reqId: string }) => RelayMessage,
  ): Promise<RelayMessage | null> => {
    const to = hostId();
    if (!to) return Promise.resolve(null);
    const reqId = newId();
    return new Promise((resolve) => {
      const done = (msg: RelayMessage | null) => {
        clearTimeout(timer);
        waiting.delete(reqId);
        resolve(msg);
      };
      const timer = setTimeout(() => done(null), REPLY_TIMEOUT_MS);
      waiting.set(reqId, done);
      transport.publish(channel, build({ from: selfId, to, reqId }));
    });
  };

  return {
    async requestOffer() {
      const reply = await ask((base) => ({ kind: 'offer-request', ...base }));
      return reply?.kind === 'offer' ? reply.offer : null;
    },
    async sendAnswer(text) {
      const reply = await ask((base) => ({ kind: 'answer', ...base, text }));
      return reply?.kind === 'result' ? reply.result : 'refused';
    },
    stop,
  };
}

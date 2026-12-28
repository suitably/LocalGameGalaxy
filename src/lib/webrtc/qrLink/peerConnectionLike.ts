/**
 * The part of `RTCPeerConnection` the QR-signaled link uses [ID: LIB-WEBRTC-QR-PEER-LIKE]
 *
 * Narrow on purpose, so tests can pass a fake and the link never depends on anything a browser
 * might not have. A real `RTCPeerConnection` / `RTCDataChannel` satisfies these types as is.
 */
import { parseSdp, type HandshakeDescription } from '../logic/compactSdp';
import { localId } from '../../secureRandom';
import { createFrameReader, toFrames } from './chunking';

export interface DataChannelLike {
  readonly readyState: string;
  /** Bytes the browser has not sent yet. */
  readonly bufferedAmount?: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: string, listener: (event: Event) => void): void;
}

export interface PeerConnectionLike {
  readonly localDescription: { sdp: string } | null;
  readonly iceGatheringState: string;
  readonly connectionState: string;
  createDataChannel(label: string): DataChannelLike;
  /** Without an argument the browser creates the offer or answer that fits the state. */
  setLocalDescription(): Promise<void>;
  setRemoteDescription(description: { type: 'offer' | 'answer'; sdp: string }): Promise<void>;
  close(): void;
  addEventListener(type: string, listener: (event: Event) => void): void;
}

export type PeerConnectionFactory = () => PeerConnectionLike;

/**
 * No STUN: the QR handshake is for devices on one network, and a party without internet must not
 * wait for STUN timeouts (ADR-0014).
 */
export const createLanPeerConnection: PeerConnectionFactory = () =>
  new RTCPeerConnection({ iceServers: [] });

export interface GatherTiming {
  /** Wait this long after the first candidate for further ones. */
  settleMs: number;
  /** Give up waiting for a first candidate after this long. */
  maxMs: number;
}

export const DEFAULT_GATHER_TIMING: GatherTiming = { settleMs: 300, maxMs: 3000 };

const hasCandidate = (event: Event): boolean =>
  'candidate' in event && event.candidate !== null && event.candidate !== undefined;

/**
 * Resolves when ICE gathering is complete, or `settleMs` after the first candidate, or after
 * `maxMs`. Without STUN the state may never reach `complete` (measured in Chromium 158), so the
 * state alone is not enough.
 */
export function waitForCandidates(pc: PeerConnectionLike, timing: GatherTiming): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') {
      resolve();
      return;
    }
    let settle: ReturnType<typeof setTimeout> | null = null;
    const giveUp = setTimeout(done, timing.maxMs);
    function done() {
      clearTimeout(giveUp);
      if (settle) clearTimeout(settle);
      resolve();
    }
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') done();
    });
    pc.addEventListener('icecandidate', (event) => {
      // The end-of-candidates event (candidate null) means gathering is over.
      if (!hasCandidate(event)) done();
      else settle ??= setTimeout(done, timing.settleMs);
    });
  });
}

/** Creates the local offer or answer and returns its handshake data once candidates are in. */
export async function describeLocal(
  pc: PeerConnectionLike,
  timing: GatherTiming,
): Promise<HandshakeDescription | null> {
  await pc.setLocalDescription();
  await waitForCandidates(pc, timing);
  return pc.localDescription ? parseSdp(pc.localDescription.sdp) : null;
}

/**
 * Calls `onLost` when the connection is lost for good. A guest that closes its tab or leaves the
 * Wi-Fi does not close the data channel; the connection state turns `failed` after the ICE
 * timeout instead. `disconnected` is not final (it can recover) and is ignored.
 */
export function watchConnectionLost(pc: PeerConnectionLike, onLost: () => void): void {
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') onLost();
  });
}

/** The text of a data-channel message event, or null for binary and other events. */
const messageText = (event: Event): string | null =>
  'data' in event && typeof event.data === 'string' ? event.data : null;

/**
 * A reader for one data channel: gives the JSON of each complete message, or `undefined` for a
 * frame of a message that is not complete yet and for anything that is not JSON.
 */
export function createMessageReader(): (event: Event) => unknown {
  const readFrame = createFrameReader();
  return (event) => {
    const received = messageText(event);
    const text = received === null ? null : readFrame(received);
    if (text === null) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  };
}

/** `refused`: too large (`MAX_CHUNKS`), or the channel did not take it (send buffer full). */
export type SendResult = 'sent' | 'closed' | 'refused';

/** Sends `data` as JSON, in several frames if it is large. */
export function sendJson(channel: DataChannelLike, data: unknown): SendResult {
  if (channel.readyState !== 'open') return 'closed';
  const frames = toFrames(JSON.stringify(data), localId());
  if (!frames) return 'refused';
  try {
    for (const frame of frames) channel.send(frame);
  } catch {
    // The browser throws when its send buffer is full; the reader drops the partial message.
    return 'refused';
  }
  return 'sent';
}

/** The first message a guest sends: the id the host addresses it by. */
export interface QrIdentifyMessage {
  type: 'identify';
  deviceId: string;
}

export const isQrIdentify = (data: unknown): data is QrIdentifyMessage =>
  typeof data === 'object' &&
  data !== null &&
  'type' in data &&
  data.type === 'identify' &&
  'deviceId' in data &&
  typeof data.deviceId === 'string';

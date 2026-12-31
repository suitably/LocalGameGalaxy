/**
 * The host offers its library to a guest with a host of their own [ID: LOGIC-PARTY-LIBRARY-OFFER]
 *
 * The messages, what each side shows and when an offer ends. Pure: the room and the servers are in
 * `libraryOfferRoom.ts`. The share itself is the ordinary one-time share (ADR-0015 decision 4);
 * only its address and code travel, sealed for the guest's known device (decision 5).
 */
import type { SealedBox } from '../../room-game/sealed';
import { CompanionRequestError, isTimeout } from '../../../lib/companion/companionRequest';
import type { ShareStatus } from '../../../lib/companion/libraryShareApi';

const OFFER_KIND = 'library-offer';
export const offerChannel = (roomId: string): string => `offer_${roomId}`;

/** What the room and the brokers see: who talks to whom, and a box only `to` can open. */
export interface OfferMessage {
  kind: typeof OFFER_KIND;
  from: string;
  to: string;
  box: SealedBox;
}

/** Inside the box. Room and both players are repeated, so a box cannot be turned around. */
export type OfferBody = { id: string; roomId: string; from: string; to: string } & (
  | { t: 'offer'; address: string; code: string; codeLeftMs: number }
  /** Host to guest. */
  | { t: 'withdrawn' }
  /** Guest to host. */
  | { t: 'seen' | 'opened' | 'declined' }
);

export const offerMessage = (from: string, to: string, box: SealedBox): OfferMessage => ({
  kind: OFFER_KIND,
  from,
  to,
  box,
});

const isText = (v: unknown, max = 200): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max;

export function parseOfferMessage(raw: unknown): OfferMessage | null {
  const { kind, from, to, box } = (raw ?? {}) as Partial<OfferMessage>;
  if (kind !== OFFER_KIND || !isText(from) || !isText(to)) return null;
  if (!isText(box?.iv, 64) || !isText(box?.data, 4000)) return null;
  return offerMessage(from, to, { iv: box.iv, data: box.data });
}

/** An opened box, if it was made for this room, this sender and this receiver. */
export function parseOfferBody(
  raw: unknown,
  expected: { roomId: string; from: string; to: string },
): OfferBody | null {
  const body = (raw ?? {}) as Record<string, unknown>;
  const { t, id, roomId, from, to, address, code, codeLeftMs } = body;
  if (!isText(id) || roomId !== expected.roomId) return null;
  if (from !== expected.from || to !== expected.to) return null;
  const base = { id, ...expected };
  if (t === 'withdrawn' || t === 'seen' || t === 'opened' || t === 'declined') {
    return { ...base, t };
  }
  if (t !== 'offer' || !isText(address) || !isText(code)) return null;
  if (typeof codeLeftMs !== 'number' || !Number.isFinite(codeLeftMs)) return null;
  return { ...base, t, address, code, codeLeftMs };
}

// ─── The owner's side ───────────────────────────────────────────────────

export interface SentOffer {
  id: string;
  guestId: string;
  address: string;
  code: string;
  /** When the one-time code stops working. */
  codeExpiresAt: number;
  /** When the share ends; also tells this share from a later one. */
  expiresAt: number;
  reply: 'seen' | 'opened' | 'declined' | null;
  /** A device redeemed the code. */
  joined: boolean;
  /** The server has no such share any more. */
  ended: boolean;
}

export type SentState =
  'sent' | 'seen' | 'opened' | 'joined' | 'declined' | 'codeExpired' | 'ended';

export function sentState(offer: SentOffer, now: number): SentState {
  if (offer.reply === 'declined') return 'declined';
  if (offer.ended || offer.expiresAt <= now) return 'ended';
  if (offer.joined) return 'joined';
  if (offer.codeExpiresAt <= now) return 'codeExpired';
  return offer.reply ?? 'sent';
}

/** The guest may not have it, or may have reloaded: the offer is sent again. */
export const isRepeated = (state: SentState): boolean =>
  state === 'sent' || state === 'seen' || state === 'opened';

/** Takes over what the own server says about its share. */
export function withShareStatus(offer: SentOffer, status: ShareStatus, now: number): SentOffer {
  // Closed, run out, or replaced by a share opened elsewhere (Settings, another window).
  if (!status.active || status.expiresAt !== offer.expiresAt) return { ...offer, ended: true };
  const joined = status.peer !== null;
  const codeGone = !joined && !status.codePending;
  return { ...offer, joined, codeExpiresAt: codeGone ? now : offer.codeExpiresAt };
}

/** A later reply never takes an earlier one back: repeats arrive out of order. */
export function withReply(offer: SentOffer, reply: 'seen' | 'opened' | 'declined'): SentOffer {
  if (offer.reply === 'declined' || (reply === 'seen' && offer.reply === 'opened')) return offer;
  return { ...offer, reply };
}

// ─── The guest's side ───────────────────────────────────────────────────

/** Why "Look" did not work. */
export type LookFailure =
  /** The guest's own host does not answer. */
  | { why: 'ownHostDown' }
  /** The two hosts cannot reach each other. */
  | { why: 'unreachable' }
  /** The code ran out, was used up or the share was closed. */
  | { why: 'codeGone' }
  | { why: 'other'; error: unknown };

export interface ReceivedOffer {
  id: string;
  hostId: string;
  address: string;
  code: string;
  /** By this device's clock. */
  codeExpiresAt: number;
  withdrawn: boolean;
  connecting: boolean;
  failure: LookFailure | null;
}

/** The offer after `body` arrived; `done` are ids this device has answered for good. */
export function receiveOffer(
  current: ReceivedOffer | null,
  body: OfferBody,
  done: ReadonlySet<string>,
  now: number,
): ReceivedOffer | null {
  if (done.has(body.id)) return current;
  if (body.t === 'withdrawn') {
    return current?.id === body.id ? { ...current, withdrawn: true } : current;
  }
  if (body.t !== 'offer') return current;
  const codeExpiresAt = now + body.codeLeftMs;
  // A repeat only moves the end; what the user saw so far stays.
  if (current?.id === body.id) return { ...current, codeExpiresAt };
  const { id, from, address, code } = body;
  return {
    id,
    hostId: from,
    address,
    code,
    codeExpiresAt,
    withdrawn: false,
    connecting: false,
    failure: null,
  };
}

export type ReceivedState = 'offered' | 'connecting' | 'withdrawn' | 'codeExpired';

export function receivedState(offer: ReceivedOffer, now: number): ReceivedState {
  if (offer.connecting) return 'connecting';
  if (offer.withdrawn) return 'withdrawn';
  if (offer.failure?.why === 'codeGone' || offer.codeExpiresAt <= now) return 'codeExpired';
  return 'offered';
}

/** The pull client's texts for "the other server cannot be reached" (`pullClient.ts`). */
const UNREACHABLE = /did not answer|on the local network|address could not be found/;
/** Its text for a code or share the other server does not accept. */
const CODE_GONE = /share has ended or the code was wrong/;

/**
 * A failed request to the guest's own server. `asked`: what was asked of it. No answer at all means
 * the own host does not run; a timeout of `connect` means it waited for the other one.
 */
export function lookFailure(error: unknown, asked: 'status' | 'connect'): LookFailure {
  if (error instanceof CompanionRequestError) {
    const reason = error.reason ?? '';
    if (UNREACHABLE.test(reason)) return { why: 'unreachable' };
    if (CODE_GONE.test(reason)) return { why: 'codeGone' };
    return { why: 'other', error };
  }
  return { why: asked === 'connect' && isTimeout(error) ? 'unreachable' : 'ownHostDown' };
}

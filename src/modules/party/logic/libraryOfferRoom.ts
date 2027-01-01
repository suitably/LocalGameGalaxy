/**
 * One room's library offers on this device [ID: MOD-PARTY-LIBRARY-OFFER-ROOM]
 *
 * As the party's host it opens a share on the own server for one guest and sends address and code
 * sealed; as a guest it takes the host's offer and hands it to the own server. Kept after the lobby
 * is left, so the offer goes on being sent and answers arrive. Rules: `libraryOffer.ts`.
 */
import { libraryShareApi } from '../../../lib/companion/libraryShareApi';
import { localId } from '../../../lib/secureRandom';
import { getRoomTransport, type RoomTransport } from '../../room-game';
import { deviceSealKeys, SealChannel, type SealedBox } from '../../room-game/sealed';
import {
  isRepeated,
  lookFailure,
  offerChannel,
  offerMessage,
  parseOfferBody,
  parseOfferMessage,
  receivedState,
  receiveOffer,
  sentState,
  withReply,
  withShareStatus,
  type OfferBody,
  type ReceivedOffer,
  type SentOffer,
} from './libraryOffer';
import { partyDeviceKeys } from './partyDeviceKeys';
import { universalPartyManager } from './universalPartyManager';

export const OFFER_REPEAT_MS = 4000;

export interface LibraryOffers {
  sent: SentOffer | null;
  received: ReceivedOffer | null;
}

export interface LibraryOfferDeps {
  transport: RoomTransport;
  myId: string;
  hostId: () => string | undefined;
  /** The known key of a player's device; none while a second device claims to be them. */
  keyOf: (id: string) => string | undefined;
  seal: (key: string, value: unknown) => Promise<SealedBox | undefined>;
  open: (key: string, box: SealedBox) => Promise<unknown>;
  api: Pick<
    typeof libraryShareApi,
    'openShare' | 'closeShare' | 'shareStatus' | 'pullStatus' | 'connect'
  >;
  now: () => number;
}

export interface LibraryOfferRoom {
  offers(): LibraryOffers;
  subscribe(listener: () => void): () => void;
  /**
   * Host: opens a share for this guest; an earlier offer ends. While a device has joined the open
   * share (it may be copying) nothing happens and its name comes back, unless `endJoined`.
   * Throws what the server says.
   */
  offer(guestId: string, endJoined?: boolean): Promise<{ joined: string } | undefined>;
  /** Host: closes the share and takes the offer back. */
  withdraw(): Promise<void>;
  /** Guest: connects the own server to the offered share; true when it is connected. */
  look(): Promise<boolean>;
  /** Guest: "Not now", or closes the notice of an offer that is over. */
  dismiss(): void;
  close(): void;
}

export function createLibraryOfferRoom(roomId: string, deps: LibraryOfferDeps): LibraryOfferRoom {
  const { transport, myId, api, now } = deps;
  const channel = offerChannel(roomId);
  const listeners = new Set<() => void>();
  const done = new Set<string>();
  let state: LibraryOffers = { sent: null, received: null };
  let timer: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  /** Boxes are opened one after another: a withdrawal must not overtake its offer. */
  let inbox: Promise<void> = Promise.resolve();

  const set = (next: Partial<LibraryOffers>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };

  const send = async (to: string, body: Record<string, unknown>) => {
    const key = deps.keyOf(to);
    if (!key) return;
    const box = await deps.seal(key, { ...body, roomId, from: myId, to });
    if (box && !closed) transport.publish(channel, offerMessage(myId, to, box));
  };

  const sendOffer = (offer: SentOffer) =>
    send(offer.guestId, {
      t: 'offer',
      id: offer.id,
      address: offer.address,
      code: offer.code,
      codeLeftMs: offer.codeExpiresAt - now(),
    });

  const stopTimer = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  const tick = async () => {
    const before = state.sent;
    if (!before) return stopTimer();
    let status;
    try {
      status = await api.shareStatus();
    } catch {
      return; // the own server is away for a moment
    }
    if (state.sent?.id !== before.id) return;
    const offer = withShareStatus(state.sent, status, now());
    const current = sentState(offer, now());
    set({ sent: offer });
    if (isRepeated(current)) await sendOffer(offer);
    // A guest that joined is watched on, so that the end of the share shows.
    else if (current !== 'joined') stopTimer();
  };

  /** Closes the own server's share if it is still the one of `offer`. */
  const closeShareOf = async (offer: SentOffer) => {
    const status = await api.shareStatus();
    if (status.active && status.expiresAt === offer.expiresAt) await api.closeShare();
  };

  const takeAnswer = (body: OfferBody) => {
    const offer = state.sent;
    if (!offer || offer.id !== body.id || offer.guestId !== body.from) return;
    if (body.t !== 'seen' && body.t !== 'opened' && body.t !== 'declined') return;
    set({ sent: withReply(offer, body.t) });
    if (body.t === 'declined') {
      stopTimer();
      // Nobody else has the code; a share that stays open would only run out.
      void closeShareOf(offer).catch(() => undefined);
    }
  };

  const takeOffer = async (body: OfferBody) => {
    set({ received: receiveOffer(state.received, body, done, now()) });
    if (body.t === 'offer' && !done.has(body.id)) await send(body.from, { t: 'seen', id: body.id });
  };

  const receive = async (raw: unknown) => {
    const message = parseOfferMessage(raw);
    if (!message || message.to !== myId || message.from === myId) return;
    const key = deps.keyOf(message.from);
    if (!key) return;
    const body = parseOfferBody(await deps.open(key, message.box), {
      roomId,
      from: message.from,
      to: myId,
    });
    if (!body || closed) return;
    if (body.t === 'offer' || body.t === 'withdrawn') {
      // Only the party's host offers.
      if (body.from === deps.hostId()) await takeOffer(body);
    } else takeAnswer(body);
  };

  const unsubscribe = transport.subscribe(channel, (raw) => {
    inbox = inbox.then(() => receive(raw)).catch(() => undefined);
  });

  const finish = (id: string) => {
    done.add(id);
    if (state.received?.id === id) set({ received: null });
  };

  const patchReceived = (id: string, patch: Partial<ReceivedOffer>) => {
    if (state.received?.id === id) set({ received: { ...state.received, ...patch } });
  };

  const withdraw = async () => {
    const offer = state.sent;
    if (!offer) return;
    await closeShareOf(offer);
    stopTimer();
    set({ sent: null });
    await send(offer.guestId, { t: 'withdrawn', id: offer.id });
  };

  return {
    offers: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async offer(guestId, endJoined = false) {
      if (!deps.keyOf(guestId)) return;
      // Also a share opened in Settings or by an earlier page: a new one would cut its copy off.
      const { peer } = await api.shareStatus();
      if (peer && !endJoined) return { joined: peer.name };
      await withdraw();
      const opened = await api.openShare(false);
      const offer: SentOffer = {
        id: localId(),
        guestId,
        address: opened.address,
        code: opened.code,
        codeExpiresAt: opened.codeExpiresAt,
        expiresAt: opened.expiresAt,
        reply: null,
        joined: false,
        ended: false,
      };
      set({ sent: offer });
      stopTimer();
      timer = setInterval(() => void tick(), OFFER_REPEAT_MS);
      await sendOffer(offer);
    },
    withdraw,

    async look() {
      const offer = state.received;
      if (!offer || receivedState(offer, now()) !== 'offered') return false;
      patchReceived(offer.id, { connecting: true, failure: null });
      let asked: 'status' | 'connect' = 'status';
      try {
        await api.pullStatus();
        asked = 'connect';
        await api.connect(offer.address, offer.code);
      } catch (error: unknown) {
        patchReceived(offer.id, { connecting: false, failure: lookFailure(error, asked) });
        return false;
      }
      finish(offer.id);
      await send(offer.hostId, { t: 'opened', id: offer.id });
      return true;
    },

    dismiss() {
      const offer = state.received;
      if (!offer) return;
      const wasOpen = receivedState(offer, now()) === 'offered';
      finish(offer.id);
      if (wasOpen) void send(offer.hostId, { t: 'declined', id: offer.id });
    },

    close() {
      closed = true;
      stopTimer();
      unsubscribe();
      listeners.clear();
    },
  };
}

function defaultDeps(roomId: string): LibraryOfferDeps {
  const myId = universalPartyManager.getMyPlayerId();
  const sealing = new SealChannel(undefined, deviceSealKeys(myId));
  return {
    transport: getRoomTransport(roomId),
    myId,
    hostId: () => universalPartyManager.getRoomState()?.hostId,
    keyOf: (id) =>
      partyDeviceKeys.rivalOf(roomId, id) ? undefined : partyDeviceKeys.keyOf(roomId, id),
    seal: (key, value) => sealing.sealForDevice(key, value),
    open: (key, box) => sealing.openFromDevice(key, box),
    api: libraryShareApi,
    now: Date.now,
  };
}

let followed: { roomId: string; room: LibraryOfferRoom } | null = null;

/** The offers of `roomId` on this device; following another room ends the previous one. */
export function followLibraryOffers(roomId: string): LibraryOfferRoom {
  if (followed?.roomId === roomId) return followed.room;
  followed?.room.close();
  const room = createLibraryOfferRoom(roomId, defaultDeps(roomId));
  followed = { roomId, room };
  return room;
}

const NOTHING: LibraryOffers = { sent: null, received: null };

/** What `followLibraryOffers(roomId)` holds; reading it never starts or ends following. */
export const followedOffers = (roomId: string): LibraryOffers =>
  followed?.roomId === roomId ? followed.room.offers() : NOTHING;

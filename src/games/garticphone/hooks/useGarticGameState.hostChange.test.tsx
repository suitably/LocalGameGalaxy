/** A host change mid-game: the new host shows every drawing and serves a late joiner. */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  BLOB_REQUEST_DELAY_MS,
  RoomBlobs,
  RoomStatePeer,
  createMemoryTransport,
  forgetRoomRole,
  releaseRoomPeers,
  retainRoomPeer,
  setRoomRole,
  setRoomTransportFactory,
} from '../../../modules/room-game';
import {
  emptyGarticState,
  garticRoomAllows,
  garticRoomReducer,
  type GarticRoomAction,
} from '../logic/garticRoom';
import { garticDrawingContent, garticDrawingRefs } from '../logic/garticDrawings';
import { createInitialGarticState, isPlayingGartic } from '../garticEngine';
import type { GarticGameState } from '../types';
import { useGarticGameState } from './useGarticGameState';

const party = vi.hoisted(() => ({
  isHost: false,
  players: [] as { id: string; name: string; seat: number; isHost: boolean }[],
}));
vi.mock('../../../modules/party', () => ({
  usePartyRoomPlayers: () => ({
    players: party.players,
    myId: 'a',
    me: party.players.find((p) => p.id === 'a') ?? null,
    isHost: party.isHost,
  }),
  universalPartyManager: { getRoomState: () => null },
  getOrCreatePlayerName: () => 'A',
  useOnPlayerReturn: () => {},
}));

const seat = (id: string) => ({ id, name: id.toUpperCase(), seat: 0, isHost: id === 'h' });
const drawing = (id: string) => `{"elements":[],"by":"${id}"}`;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  releaseRoomPeers('ROOM');
  forgetRoomRole('ROOM');
  vi.useRealTimers();
});

/** What the game page of device `a` shows now. Effects do not run in this renderer. */
function page() {
  const shown: { game?: ReturnType<typeof useGarticGameState> } = {};
  const Page = () => {
    shown.game = useGarticGameState({ initialRoomId: 'ROOM' });
    return null;
  };
  renderToStaticMarkup(<Page />);
  return shown.game!;
}

/** Starts what the page keeps: the drawing store and the state peer of its role. */
function startKept(role: 'host' | 'guest') {
  const missing = () => {
    throw new Error('the page keeps nothing under this key');
  };
  retainRoomPeer<RoomBlobs>('garticphone_ROOM_blobs|a', 'ROOM', missing).start();
  retainRoomPeer<RoomStatePeer<GarticGameState, GarticRoomAction>>(
    `garticphone_ROOM|a|${role}`,
    'ROOM',
    missing,
  ).start();
}

it('keeps the drawings through a host change and gives them to a late joiner', () => {
  const memory = createMemoryTransport();
  const sentToLate: string[] = [];
  const transport = {
    subscribe: memory.subscribe,
    publish(channel: string, msg: unknown) {
      const { kind, from, to } = msg as { kind: string; from: string; to?: string };
      if (kind === 'part' && to === 'late') sentToLate.push(from);
      memory.publish(channel, msg);
    },
  };
  const restore = setRoomTransportFactory(() => transport);
  party.players = ['h', 'a', 'b'].map(seat);

  /** Another device of the room, without a page. */
  const device = (id: string, isHost: boolean) => {
    const peer = new RoomStatePeer<GarticGameState, GarticRoomAction>({
      transport,
      channel: 'garticphone_ROOM',
      playerId: id,
      isHost,
      reducer: garticRoomReducer,
      authorize: garticRoomAllows,
      initialState: isHost
        ? createInitialGarticState('h', 'H', 'ROOM', party.players)
        : emptyGarticState('ROOM'),
      onChange: () => {},
    });
    const blobs = new RoomBlobs({
      transport,
      channel: 'garticphone_ROOM_blobs',
      playerId: id,
      isHost,
    });
    blobs.start();
    peer.start();
    const submit = (content: string) =>
      peer.dispatch({ type: 'stepSubmit', playerId: id, content });
    const stop = () => {
      peer.stop();
      blobs.stop();
    };
    return { peer, blobs, submit, stop };
  };
  const host = device('h', true);
  page();
  startKept('guest');
  const b = device('b', false);

  host.peer.dispatch({ type: 'restart' });
  host.submit('a cat');
  b.submit('a dog');
  page().submitStep('a cow');
  host.submit(garticDrawingContent(host.blobs.put(drawing('h'))));
  b.submit(garticDrawingContent(b.blobs.put(drawing('b'))));
  page().submitStep(drawing('a'));

  // The old host is gone, the party names the guest, and someone new arrives.
  host.stop();
  party.isHost = true;
  party.players = ['a', 'b', 'late'].map(seat);
  setRoomRole('ROOM', { hostId: 'a', standbyId: null });
  page();
  startKept('host');
  const late = device('late', false);

  const state = late.peer.current.state;
  expect(state.hostId).toBe('a');
  expect(isPlayingGartic(state, 'late')).toBe(false);
  const refs = garticDrawingRefs(state);
  expect(refs).toHaveLength(3);

  late.blobs.need(refs);
  vi.advanceTimersByTime(BLOB_REQUEST_DELAY_MS + 100);
  expect(refs.map((ref) => late.blobs.get(ref))).not.toContain(undefined);
  expect(sentToLate).toEqual(['a', 'a', 'a']);
  const shown = page().gameState.books.flatMap((book) =>
    book.steps.filter((s) => s.type === 'drawing').map((s) => s.content),
  );
  expect(shown.sort()).toEqual(['a', 'b', 'h'].map(drawing));

  late.stop();
  b.stop();
  restore();
});

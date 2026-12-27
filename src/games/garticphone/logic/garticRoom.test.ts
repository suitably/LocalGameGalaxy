import { describe, expect, it } from 'vitest';
import { RoomStatePeer, blobRef, createMemoryTransport } from '../../../modules/room-game';
import { createInitialGarticState, getGarticWaitingFor } from '../garticEngine';
import type { GarticGameState } from '../types';
import {
  emptyGarticState,
  garticRoomAllows,
  garticRoomReducer,
  type GarticRoomAction,
} from './garticRoom';
import { garticDrawingContent, garticDrawingRefs, withGarticDrawings } from './garticDrawings';

const players = ['h', 'a', 'b'].map((id) => ({ id, name: id.toUpperCase(), ready: true }));
const start = () => createInitialGarticState('h', 'H', 'ROOM', players.slice(0, 2));

function peer(t: ReturnType<typeof createMemoryTransport>, id: string, isHost: boolean) {
  return new RoomStatePeer<GarticGameState, GarticRoomAction>({
    transport: t,
    channel: 'garticphone_ROOM',
    playerId: id,
    isHost,
    reducer: garticRoomReducer,
    authorize: garticRoomAllows,
    initialState: isHost ? start() : emptyGarticState('ROOM'),
    onChange: () => {},
  });
}

describe('garticRoomReducer', () => {
  it('joins a player once and applies submits', () => {
    let s = garticRoomReducer(start(), { type: 'join', player: players[2] });
    s = garticRoomReducer(s, { type: 'join', player: players[2] });
    expect(s.players).toHaveLength(3);
    s = garticRoomReducer(s, { type: 'stepSubmit', playerId: 'a', content: 'cat' });
    expect(s.books.find((b) => b.ownerId === 'a')?.steps).toHaveLength(1);
  });

  it('forceEnd goes to lobby, restart starts over', () => {
    const ended = garticRoomReducer(start(), { type: 'forceEnd' });
    expect(ended.phase).toBe('lobby');
    expect(garticRoomReducer(ended, { type: 'restart' }).phase).toBe('prompt');
  });

  it('restart deals no book to a player who left the room (#1787)', () => {
    const three = createInitialGarticState('h', 'H', 'ROOM', players);
    const again = garticRoomReducer(three, { type: 'restart', playerIds: ['b', 'h'] });
    expect(again.players.map((p) => p.id)).toEqual(['h', 'b']);
    expect(again.books.map((b) => b.ownerId)).toEqual(['h', 'b']);
    expect(again.totalRounds).toBe(2);
    expect(again.assignments).toEqual({ h: 'h', b: 'b' });
  });

  it('restart keeps everyone for an app that names nobody, or an empty roster', () => {
    const three = createInitialGarticState('h', 'H', 'ROOM', players);
    expect(garticRoomReducer(three, { type: 'restart' }).totalRounds).toBe(3);
    expect(garticRoomReducer(three, { type: 'restart', playerIds: [] }).totalRounds).toBe(3);
  });

  it('authorizes only own submits and host-only controls', () => {
    const s = start();
    const submit: GarticRoomAction = { type: 'stepSubmit', playerId: 'a', content: 'x' };
    expect(garticRoomAllows(s, submit, 'a')).toBe(true);
    expect(garticRoomAllows(s, submit, 'b')).toBe(false);
    expect(garticRoomAllows(s, { type: 'forceEnd' }, 'a')).toBe(false);
    expect(garticRoomAllows(s, { type: 'join', player: players[2] }, 'a')).toBe(false);
    expect(garticRoomAllows(s, { type: 'restart' }, 'h')).toBe(true);
  });
});

describe('Gartic round over RoomStatePeer', () => {
  it('host + 2 guests finish a round to the reveal', () => {
    const t = createMemoryTransport();
    const host = peer(t, 'h', true);
    host.start();
    host.dispatch({ type: 'restart' });
    const a = peer(t, 'a', false);
    a.start();
    const b = peer(t, 'b', false);
    b.start();
    expect(b.isSynced).toBe(true);
    host.dispatch({ type: 'join', player: players[2] }); // host joins roster players
    expect(a.current.state.players).toHaveLength(3);

    // a guest cannot submit for somebody else
    b.dispatch({ type: 'stepSubmit', playerId: 'a', content: 'fake' });
    expect(host.current.state.books.every((bk) => bk.steps.length === 0)).toBe(true);

    for (let round = 0; round < 3; round++) {
      host.dispatch({ type: 'stepSubmit', playerId: 'h', content: `h${round}` });
      a.dispatch({ type: 'stepSubmit', playerId: 'a', content: `a${round}` });
      b.dispatch({ type: 'stepSubmit', playerId: 'b', content: `b${round}` });
    }
    expect(host.current.state.phase).toBe('reveal');
    expect(b.current.state.phase).toBe('reveal');
    expect(a.current.state.books.every((bk) => bk.steps.length === 3)).toBe(true);
  });
});

describe('gartic phone with an away player', () => {
  it('waits for the sentences of the first round, but not for who handed one in or joined late', () => {
    let s = garticRoomReducer(start(), { type: 'restart' });
    expect(s.phase).toBe('prompt');
    expect(getGarticWaitingFor(s).map((p) => p.id)).toEqual(['h', 'a']);
    s = garticRoomReducer(s, { type: 'stepSubmit', playerId: 'h', content: 'x', roundIndex: 0 });
    s = garticRoomReducer(s, { type: 'join', player: players[2] });
    expect(getGarticWaitingFor(s).map((p) => p.id)).toEqual(['a']);
    const sitsOut = { ...s, assignments: { ...s.assignments, a: '' } };
    expect(getGarticWaitingFor(sitsOut)).toEqual([]);
  });

  it('cannot tell the round of a submit from an older app, and takes it (known limit)', () => {
    let s = garticRoomReducer(start(), { type: 'restart' });
    s = garticRoomReducer(s, { type: 'stepSubmit', playerId: 'h', content: 'x', roundIndex: 0 });
    s = garticRoomReducer(s, { type: 'skip', playerId: 'a' });
    const late: GarticRoomAction = { type: 'stepSubmit', playerId: 'a', content: 'late' };
    expect(garticRoomReducer(s, late)).not.toBe(s);
  });

  it('drops a submit that arrives after its round was skipped', () => {
    let s = garticRoomReducer(start(), { type: 'restart' });
    s = garticRoomReducer(s, { type: 'stepSubmit', playerId: 'h', content: 'x', roundIndex: 0 });
    s = garticRoomReducer(s, { type: 'skip', playerId: 'a' });
    expect(s.roundIndex).toBe(1);
    const late: GarticRoomAction = {
      type: 'stepSubmit',
      playerId: 'a',
      content: 'a sentence',
      roundIndex: 0,
    };
    expect(garticRoomReducer(s, late)).toBe(s);
  });

  it('ignores a skip for a late joiner, who has no book', () => {
    let s = garticRoomReducer(start(), { type: 'stepSubmit', playerId: 'h', content: 'x' });
    s = garticRoomReducer(s, { type: 'join', player: players[2] });
    expect(garticRoomReducer(s, { type: 'skip', playerId: 'b' })).toBe(s);
  });

  it('hands in an empty step so the round ends, on the host word only', () => {
    const skip: GarticRoomAction = { type: 'skip', playerId: 'a' };
    expect(garticRoomAllows(start(), skip, 'a')).toBe(false);
    expect(garticRoomAllows(start(), skip, 'h')).toBe(true);
    let s = garticRoomReducer(start(), { type: 'stepSubmit', playerId: 'h', content: 'cat' });
    s = garticRoomReducer(s, skip);
    expect(s.roundIndex).toBe(1);
    // The drawing round: the skipped drawing is one without a stroke.
    s = garticRoomReducer(s, skip);
    const drawn = s.books.flatMap((b) => b.steps).find((step) => step.type === 'drawing');
    expect(drawn?.content).toBe(JSON.stringify({ elements: [] }));
  });
});

describe('gartic phone skip with drawings by reference', () => {
  it('leaves no drawing to wait for in place of a skipped player', () => {
    const skip: GarticRoomAction = { type: 'skip', playerId: 'a' };
    let s = garticRoomReducer(start(), { type: 'stepSubmit', playerId: 'h', content: 'cat' });
    s = garticRoomReducer(s, skip);
    const ref = blobRef('the drawing of the host');
    s = garticRoomReducer(s, {
      type: 'stepSubmit',
      playerId: 'h',
      content: garticDrawingContent(ref),
    });
    s = garticRoomReducer(s, skip);
    expect(s.roundIndex).toBe(2);
    // Only the drawing that exists is asked for, and the skipped one needs no store.
    expect(garticDrawingRefs(s)).toEqual([ref]);
    const shown = withGarticDrawings(
      s,
      () => undefined,
      () => false,
    );
    const drawn = shown.books.flatMap((b) => b.steps).filter((step) => step.type === 'drawing');
    expect(drawn.map((step) => step.content).sort()).toEqual(['', '{"elements":[]}']);
  });
});

/** A modified client that holds the room key and claims to be another player (#1228). */
import { describe, expect, it } from 'vitest';
import { createMemoryTransport } from '../roomTransport';
import { DeviceSeals } from './deviceSeals';
import { SealChannel } from './sealChannel';
import { generateSealKeyPair, packPublicKey, type SealedBox } from './sealCrypto';
import { SealedRoomPeer, type SealedGame } from './sealedRoomPeer';

interface State {
  ids: string[];
  helpers: Record<string, string>;
  moves: string[];
}
type Action =
  | { type: 'DEAL'; ids: string[] }
  | { type: 'MOVE'; player: string }
  | { type: 'HELP'; player: string; helper: string };
interface View {
  players: { id: string }[];
  secret: string | null;
  moves: string[];
}
interface Wire {
  kind: string;
  from: string;
  rev: number;
  epoch: number;
  hostKey: string;
  table: View;
  seats: Record<string, { sealed: SealedBox }>;
  box?: SealedBox;
}

const GAME: SealedGame<State, Action, View> = {
  reducer: (state, action) => {
    if (action.type === 'DEAL') return { ...state, ids: action.ids };
    if (action.type === 'MOVE') return { ...state, moves: [...state.moves, action.player] };
    return { ...state, helpers: { ...state.helpers, [action.player]: action.helper } };
  },
  allows: (_state, action, from, hostId) =>
    action.type === 'DEAL' ? from === hostId : action.player === from,
  playerIds: (state) => state.ids,
  viewFor: ({ ids, moves }, seat) => ({
    players: ids.map((id) => ({ id })),
    secret: seat === null ? null : `secret of ${ids[seat]}`,
    moves,
  }),
  helpersOf: (state) => state.helpers,
};
type Peer = SealedRoomPeer<State, Action, View>;

/** Host `h`, players `a` and `b`, and `m`: a member of the room who cheats. */
async function room(channel = 'c') {
  const t = createMemoryTransport();
  const wire: Wire[] = [];
  t.subscribe(channel, (msg) => wire.push(msg as Wire));
  const pairs: Record<string, Promise<CryptoKeyPair>> = {};
  const keys: Record<string, string> = {};
  for (const id of ['h', 'a', 'b', 'm']) {
    pairs[id] = generateSealKeyPair();
    keys[id] = await packPublicKey((await pairs[id]).publicKey);
  }
  const heard: [string, string][] = [];
  const make = (id: string, isHost = false, keyPair = pairs[id], known = keys): Peer => {
    const peer = new SealedRoomPeer(GAME, {
      transport: t,
      channel,
      playerId: id,
      isHost,
      initialState: { ids: [], helpers: {}, moves: [] },
      onChange: () => {},
      keyPair,
      onKey: (player, key) => heard.push([player, key]),
    });
    peer.setKnownKeys(known);
    peer.start();
    return peer;
  };
  const peers = [make('h', true), make('a'), make('b')];
  const [h, a, b] = peers;
  const settle = async (...more: Peer[]) => {
    for (let i = 0; i < 10; i++) for (const p of [...peers, ...more]) await p.idle();
  };
  h.dispatch({ type: 'DEAL', ids: ['h', 'a', 'b'] });
  await settle();
  /** What the cheater can seal and open, saying it is `from`. */
  const cheat = (from: string) => {
    const seals = new DeviceSeals({ seals: new SealChannel(true, pairs.m), myId: from, channel });
    seals.setKnownKeys(keys);
    return seals;
  };
  const views = () => wire.filter((w) => w.kind === 'views').at(-1)!;
  const actions = () => wire.filter((w) => w.kind === 'action');
  return { t, h, a, b, make, settle, cheat, keys, pairs, heard, views, actions };
}
const move = (player: string): Action => ({ type: 'MOVE', player });

describe('a device that says hello as another player', () => {
  it('gets no view it can open, and the player keeps theirs', async () => {
    const { t, a, settle, cheat, keys, heard, views } = await room();
    t.publish('c', { kind: 'hello', from: 'a', key: keys.m });
    await settle();
    const box = views().seats.a.sealed;
    expect(await cheat('a').open('views', 'h', box)).toBeNull();
    expect(a.current?.secret).toBe('secret of a');
    // The party is told about the second key, and nothing else changes.
    expect(heard).toContainEqual(['a', keys.m]);
  });

  it('shows nothing and reports why: the host seals for the known device', async () => {
    const { a, make, settle, pairs } = await room();
    const posing = make('a', false, pairs.m);
    await settle(posing);
    expect(posing.current).toBeNull();
    expect(posing.isRefused).toBe(true);
    expect(a.isRefused).toBe(false);
  });

  it('cannot play for the player either', async () => {
    const { h, make, settle, pairs } = await room();
    const posing = make('a', false, pairs.m);
    await settle(posing);
    posing.dispatch(move('a'));
    await settle(posing);
    expect(h.current?.moves).toEqual([]);
  });
});

describe('a forged action', () => {
  it('is refused in clear, in a box of another device and under its own id', async () => {
    const { t, h, settle, cheat, views } = await room();
    const { epoch } = views();
    const sealed = async (from: string) =>
      cheat(from).seal('action', 'h', { action: move('a'), epoch, id: `x-${from}` });
    t.publish('c', { kind: 'action', from: 'a', action: move('a') });
    t.publish('c', { kind: 'action', from: 'a', box: await sealed('a') });
    t.publish('c', { kind: 'action', from: 'a', box: await sealed('m') });
    t.publish('c', { kind: 'action', from: 'm', box: await sealed('m') });
    t.publish('c', { kind: 'action', from: 'h', action: { type: 'DEAL', ids: ['m'] } });
    await settle();
    expect(h.current).toMatchObject({
      moves: [],
      players: [{ id: 'h' }, { id: 'a' }, { id: 'b' }],
    });
  });

  it('counts once: a recorded box does nothing, also in the next run', async () => {
    const { t, h, a, make, settle, actions } = await room();
    a.dispatch(move('a'));
    await settle();
    const [recorded] = actions();
    t.publish('c', recorded);
    await settle();
    expect(h.current?.moves).toEqual(['a']);

    h.stop();
    const next = make('h', true);
    await settle(next);
    t.publish('c', recorded);
    await settle(next);
    expect(next.current?.moves).toEqual([]);
    a.dispatch(move('a'));
    await settle(next);
    expect(next.current?.moves).toEqual(['a']);
  });

  it('a box from another game of the room is refused', async () => {
    const other = await room('other');
    other.a.dispatch(move('a'));
    await other.settle();
    const { t, h, settle, pairs, keys, views } = await room();
    const elsewhere = new DeviceSeals({
      seals: new SealChannel(true, pairs.a),
      myId: 'a',
      channel: 'other',
    });
    elsewhere.setKnownKeys(keys);
    const body = { action: move('a'), epoch: views().epoch, id: 'x' };
    t.publish('c', { kind: 'action', from: 'a', box: await elsewhere.seal('action', 'h', body) });
    await settle();
    expect(h.current?.moves).toEqual([]);
  });
});

describe('a forged help grant', () => {
  it('shows the hand to nobody; the real one shows it to the chosen helper only', async () => {
    const { t, a, b, make, settle, cheat, pairs, views } = await room();
    const m = make('m');
    await settle(m);
    expect(m.current?.secret).toBeNull();
    const grant: Action = { type: 'HELP', player: 'a', helper: 'm' };
    const body = { action: grant, epoch: views().epoch, id: 'x' };
    t.publish('c', { kind: 'action', from: 'a', action: grant });
    t.publish('c', { kind: 'action', from: 'a', box: await cheat('a').seal('action', 'h', body) });
    m.dispatch(grant);
    await settle(m);
    expect(m.helped).toEqual({});

    a.dispatch({ type: 'HELP', player: 'a', helper: 'b' });
    await settle(m);
    expect(b.helped.a?.secret).toBe('secret of a');
    expect(m.helped).toEqual({});
    // Posing as the helper does not open the helper's box.
    const posing = make('b', false, pairs.m);
    await settle(posing);
    expect(posing.helped).toEqual({});
  });
});

describe('a forged host', () => {
  const forged = (views: Wire, from: string, seats: unknown) => ({
    ...views,
    from,
    rev: 50,
    epoch: views.epoch + 1e9,
    table: { players: [{ id: 'x' }], secret: null, moves: ['forged'] },
    seats,
  });
  const role = { hostId: 'h', standbyId: null };

  it('cannot show a game under the host’s name: clear, foreign and old boxes are refused', async () => {
    const { t, h, a, make, settle, cheat, views } = await room();
    const watcher = make('m');
    await settle(watcher);
    const before = views();
    const fake = { ...before.table, moves: ['forged'] };
    const { rev, epoch } = forged(before, 'h', {});
    const box = await cheat('h').seal('views', 'a', { view: fake, rev, epoch });
    const clear = { clear: { view: fake } };
    for (const seats of [{}, { a: { sealed: box } }, { a: clear, m: clear }, before.seats]) {
      t.publish('c', forged(before, 'h', seats));
    }
    await settle(watcher);
    expect(a.current).toMatchObject({ secret: 'secret of a', moves: [] });
    expect(watcher.current?.moves).toEqual([]);
    // The real host is still followed.
    h.dispatch(move('h'));
    await settle(watcher);
    expect([a.current?.moves, watcher.current?.moves]).toEqual([['h'], ['h']]);
  });

  it('a member who is not the room’s host cannot run the game under their own name', async () => {
    const { t, h, a, b, settle, cheat, views } = await room();
    for (const p of [h, a, b]) p.setRoomRole(role);
    const { rev, epoch } = forged(views(), 'm', {});
    const body = { view: { ...views().table, moves: ['forged'] }, rev, epoch };
    const seats = Object.fromEntries(
      await Promise.all(
        ['h', 'a', 'b'].map(async (id) => [
          id,
          { sealed: await cheat('m').seal('views', id, body) },
        ]),
      ),
    );
    t.publish('c', forged(views(), 'm', seats));
    await settle();
    expect([h.isHost, a.current?.moves, b.current?.moves]).toEqual([true, [], []]);
    // Followed before the party said who hosts: dropped as soon as it does.
    const { t: t2, a: early, settle: settle2, cheat: cheat2, views: views2 } = await room();
    const next = { ...body, epoch: views2().epoch + 1e9 };
    const box = await cheat2('m').seal('views', 'a', next);
    t2.publish('c', forged(views2(), 'm', { a: { sealed: box } }));
    await settle2();
    expect(early.current?.moves).toEqual(['forged']);
    early.setRoomRole(role);
    await settle2();
    expect(early.current).toMatchObject({ secret: 'secret of a', moves: [] });
  });
});

describe('a player whose device lost its key', () => {
  it('is locked out until the host allows the new device, which then replaces the old one', async () => {
    const { h, a, make, settle, keys } = await room();
    a.stop();
    const fresh = generateSealKeyPair();
    const back = make('a', false, fresh);
    await settle(back);
    expect([back.current, back.isRefused]).toEqual([null, true]);

    h.setKnownKeys({ ...keys, a: await packPublicKey((await fresh).publicKey) });
    await settle(back);
    expect(back.isRefused).toBe(false);
    expect(back.current?.secret).toBe('secret of a');
    back.dispatch(move('a'));
    await settle(back);
    expect(h.current?.moves).toEqual(['a']);
  });

  it('a host that lost its key is followed once the guest allows the new device', async () => {
    const { h, a, b, make, settle, keys, heard } = await room();
    h.stop();
    const fresh = generateSealKeyPair();
    const key = await packPublicKey((await fresh).publicKey);
    const back = make('h', true, fresh);
    back.dispatch({ type: 'DEAL', ids: ['h', 'a'] });
    await settle(back);
    expect(a.current?.players).toHaveLength(3);
    expect(heard).toContainEqual(['h', key]);
    expect(a.isRefused).toBe(false);
    a.setKnownKeys({ ...keys, h: key });
    await settle(back);
    expect([a.current?.players.length, b.current?.players.length]).toEqual([2, 3]);
  });
});

it('a TV shows the public table without a key and is no player', async () => {
  const { t, settle } = await room();
  const tv: Peer = new SealedRoomPeer(GAME, {
    keyPair: undefined,
    transport: t,
    channel: 'c',
    playerId: 'tv',
    isHost: false,
    initialState: { ids: [], helpers: {}, moves: [] },
    onChange: () => {},
    watchOnly: true,
  });
  tv.setKnownKeys({});
  tv.start();
  await settle(tv);
  expect(tv.current).toMatchObject({
    secret: null,
    players: [{ id: 'h' }, { id: 'a' }, { id: 'b' }],
  });
});

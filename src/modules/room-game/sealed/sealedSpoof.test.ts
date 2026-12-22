/** A modified client that holds the room key and claims to be another player (#1228). */
import { describe, expect, it } from 'vitest';
import { DeviceSeals } from './deviceSeals';
import { MAX_ONLOOKERS } from './deviceViews';
import { SealChannel } from './sealChannel';
import { generateSealKeyPair, packPublicKey } from './sealCrypto';
import { SealedRoomPeer } from './sealedRoomPeer';
import { GAME, move, room, type Action, type Peer, type Wire } from './testing/spoofRoom';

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

  it('cannot use up the id of an early move of another player, or read it', async () => {
    const { t, h, settle, cheat, keys, pairs, views, actions } = await room();
    const { epoch } = views();
    const early = async (from: string, seals: DeviceSeals, id: string) => {
      const body = { action: move(from), epoch, id, early: 'early-1' };
      t.publish('c', { kind: 'action', from, box: await seals.seal('action', 'h', body) });
      await settle();
    };
    const own = new DeviceSeals({ seals: new SealChannel(true, pairs.a), myId: 'a', channel: 'c' });
    own.setKnownKeys(keys);
    await early('m', cheat('m'), 'x1');
    await early('a', cheat('a'), 'x2');
    expect(h.current?.moves).toEqual(['m']);
    // The player's own move counts, once, however often it is sent.
    await early('a', own, 'x3');
    await early('a', own, 'x4');
    expect(h.current?.moves).toEqual(['m', 'a']);
    expect(JSON.stringify([views(), actions()])).not.toContain('early-1');
    expect(await own.open('views', 'h', views().seats.a.sealed)).toMatchObject({
      handled: ['early-1'],
    });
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

describe('help and a new host', () => {
  it('the helper still sees the hand after a host change, and nobody else does', async () => {
    const { h, a, b, make, settle, keys } = await room();
    const m = make('m');
    a.dispatch({ type: 'HELP', player: 'a', helper: 'm' });
    await settle(m);
    expect(m.helped.a?.secret).toBe('secret of a');
    const everyone = [h, a, b, m];
    const before = { hostId: 'h', standbyId: 'b' };
    for (const p of everyone) p.setRoomRole(before);
    h.setRoomRole({ ...before, mirrorTo: { id: 'b', key: keys.b } });
    b.setRoomRole({ ...before, mirrorFrom: { id: 'h', key: keys.h } });
    await settle(m);
    h.stop();
    const after = { hostId: 'b', standbyId: null, hostBefore: 'h' };
    for (const p of everyone) p.setRoomRole(after);
    await settle(m);
    expect(b.isHost).toBe(true);
    b.dispatch(move('b'));
    await settle(m);
    expect(m.current?.moves).toEqual(['b']);
    expect(m.helped.a).toMatchObject({ secret: 'secret of a', moves: ['b'] });
    expect([b.helped, a.helped]).toEqual([{}, {}]);
  });
});

describe('invented player ids', () => {
  it('make the views message longer up to a limit only; players and helpers keep their box', async () => {
    const { h, a, settle, keys, views } = await room();
    const invented = Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [`x${i}`, keys.m] as const),
    );
    // The invented ones first: they must not take the place of who plays or helps.
    h.setKnownKeys({ ...invented, ...keys });
    a.dispatch({ type: 'HELP', player: 'a', helper: 'm' });
    await settle();
    const boxes = Object.keys(views().seats);
    expect(boxes).toHaveLength(3 + MAX_ONLOOKERS);
    expect(boxes).toEqual(expect.arrayContaining(['a', 'b', 'm']));
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import {
  canContinueRoomGame,
  forgetRoomRole,
  releaseRoomPeers,
  setRoomRole,
} from '../roomPeerRegistry';
import { retainSealedPeer } from './retainSealedPeer';
import { running, settle, table } from './testing/sealedRoom';

afterEach(() => {
  releaseRoomPeers('R');
  forgetRoomRole('R');
});

describe('sealed game: mirror to the standby host (ADR-0015)', () => {
  it('sends the state to the standby host only, sealed', async () => {
    const { mirrors, h, s, g } = await running();
    expect(mirrors().length).toBeGreaterThan(0);
    expect(mirrors().every((m) => m.to === 's')).toBe(true);
    expect(JSON.stringify(mirrors())).not.toContain('pear');
    expect([h.canContinue, s.canContinue, g.canContinue]).toEqual([true, true, false]);
    // The standby host still shows its own view only.
    expect(s.isHost).toBe(false);
    expect(s.current).not.toHaveProperty('secret');
  });

  it('never sends a mirror without sealing', async () => {
    const { mirrors, s } = await running({ supported: false });
    expect(mirrors()).toEqual([]);
    expect(s.canContinue).toBe(false);
  });

  it('the standby host goes on after the host is lost, with the guests at their seats', async () => {
    const { h, s, g, roles } = await running();
    h.stop();
    await roles('s', null, 'h', 'sg');
    await settle(s, g);
    expect(s.isHost).toBe(true);
    expect(s.current).toMatchObject({ hostId: 's', seat: 1, moves: 1 });
    g.dispatch({ type: 'MOVE' });
    await settle(s, g);
    expect(g.current).toMatchObject({ hostId: 's', seat: 2, moves: 2 });
    expect(g.needsHello).toBe(false);
  });

  it('a planned handover moves the game, and the old host plays on as a guest', async () => {
    const { h, s, g, all, roles } = await running();
    await roles('s', 'h', 'h');
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([false, true, false]);
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(h.current).toMatchObject({ hostId: 's', seat: 0, moves: 2 });
    expect(g.current?.moves).toBe(2);
    // The new host chose the old one as its standby and hands the game back.
    await roles('h', null, 's');
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([true, false, false]);
    expect(s.current).toMatchObject({ hostId: 'h', moves: 2 });
  });

  it('hands the game over to a new room host that had no mirror before', async () => {
    const { g, all, roles } = await running();
    await roles('g', null, 'h');
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([false, false, true]);
    expect(g.current).toMatchObject({ hostId: 'g', moves: 1 });
  });

  it('an old host that reloads with an old game does not take the room back', async () => {
    const { h, s, g, make, roles, roleOf } = await running();
    h.stop();
    await roles('s', null, 'h', 'sg');
    await settle(s, g);
    s.dispatch({ type: 'MOVE' });
    await settle(s, g);
    // Its run starts later, so its epoch is ahead until the party's host answers.
    const back = make('h', true);
    back.setRoomRole(await roleOf('h', 'h', null));
    await settle(back, s, g);
    back.setRoomRole(await roleOf('h', 's', null, 'h'));
    await settle(back, s, g);
    expect([back.isHost, s.isHost]).toEqual([false, true]);
    expect(g.current).toMatchObject({ hostId: 's', moves: 2 });
    expect(back.current).toMatchObject({ hostId: 's', seat: 0, moves: 2 });
  });

  it('does not go on from a mirror that is more than one step old', async () => {
    const { h, s, g, all, roles } = await running();
    // The host sends no mirrors any more, and the standby host has not heard of it.
    await roles('h', null, undefined, 'h');
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(s.canContinue).toBe(true);
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(s.canContinue).toBe(false);
    h.stop();
    await roles('s', null, 'h', 's');
    await settle(s, g);
    expect(s.isHost).toBe(false);
  });

  it('kept peers follow the room role, also one set before they were created', async () => {
    const { make, roleOf } = table();
    // One registry for both devices here, so each peer is told its own role.
    setRoomRole('R', await roleOf('s', 'h', 's'));
    const h = retainSealedPeer('c|h', 'R', true, () => make('h', true));
    const s = retainSealedPeer('c|s', 'R', false, () => make('s', false));
    h.setRoomRole(await roleOf('h', 'h', 's'));
    h.dispatch({ type: 'DEAL', ids: ['h', 's'], secret: 'pear' });
    await settle(h, s);
    expect(s.canContinue).toBe(true);
    expect(canContinueRoomGame('R')).toBe(true);
    expect(canContinueRoomGame('OTHER')).toBe(false);
    h.stop();
    setRoomRole('R', await roleOf('s', 's', null, 'h'));
    await settle(s);
    expect(s.isHost).toBe(true);
    // The page opens again on the new host: the same running game.
    expect(retainSealedPeer('c|s', 'R', true, () => make('s', true))).toBe(s);
  });

  it('a room host with nothing to go on from starts afresh', async () => {
    const { make } = table();
    const guest = retainSealedPeer('c|s', 'R', false, () => make('s', false));
    const fresh = retainSealedPeer('c|s', 'R', true, () => make('s', true));
    expect(fresh).not.toBe(guest);
    expect(fresh.isHost).toBe(true);
  });

  it('keeps the moves of its own player until the game arrives', async () => {
    const { h, g, all, roles, roleOf } = await running();
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    // The old host has sent the game already, or is out of reach while the links change.
    h.stop();
    g.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(g.isHost).toBe(false);
    h.setRoomRole(await roleOf('h', 'g', null, 'h'));
    h.start();
    await settle(...all);
    expect(g.isHost).toBe(true);
    expect(g.current?.moves).toBe(2);
  });

  it('gives those moves to the old host if that one keeps the game', async () => {
    const { h, g, all, roles, roleOf } = await running();
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    await settle(...all);
    g.dispatch({ type: 'MOVE' });
    await settle(...all);
    // The page asks for the game every 2 s; the old host answers with views only.
    void g.hello();
    await settle(...all);
    expect(h.isHost).toBe(true);
    expect(g.current?.moves).toBe(2);
    void g.hello();
    await settle(...all);
    expect(g.current?.moves).toBe(2);
  });

  it('keeps them also when views sent before the handover arrive late', async () => {
    const { t, h, g, all, roles, roleOf } = await running();
    let old: unknown;
    t.subscribe('c', (m) => {
      if ((m as { kind: string }).kind === 'views') old = m;
    });
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    await settle(...all);
    h.stop();
    g.dispatch({ type: 'MOVE' });
    t.publish('c', old);
    await settle(...all);
    h.setRoomRole(await roleOf('h', 'g', null, 'h'));
    h.start();
    await settle(...all);
    expect(g.isHost).toBe(true);
    expect(g.current?.moves).toBe(2);
  });

  it('does not make a move twice that the old host made before it sent the game', async () => {
    const { h, g, all, roles, roleOf } = await running();
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    g.dispatch({ type: 'MOVE' });
    // Sent once more with each question for the game.
    void g.hello();
    await settle(...all);
    expect(h.current?.moves).toBe(2);
    h.setRoomRole(await roleOf('h', 'g', null, 'h'));
    await settle(...all);
    expect(g.isHost).toBe(true);
    expect(g.current?.moves).toBe(2);
  });

  it('forgets them when the peer stops', async () => {
    const { h, g, all, roles, roleOf } = await running();
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    h.stop();
    g.dispatch({ type: 'MOVE' });
    await settle(...all);
    g.stop();
    g.start();
    h.setRoomRole(await roleOf('h', 'g', null, 'h'));
    h.start();
    await settle(...all);
    expect(g.isHost).toBe(true);
    expect(g.current?.moves).toBe(1);
  });

  it('makes such a move once when the game passes through a third device', async () => {
    const { h, s, g, all, roleOf } = await running();
    // `g` already knows that it is the last of two new hosts.
    g.setRoomRole(await roleOf('g', 'g', null, 's'));
    g.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(h.current?.moves).toBe(2);
    h.setRoomRole(await roleOf('h', 's', null, 'h'));
    s.setRoomRole(await roleOf('s', 's', 'g', 'h'));
    await settle(...all);
    s.setRoomRole(await roleOf('s', 'g', null, 's'));
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([false, false, true]);
    expect(g.current?.moves).toBe(2);
  });

  it('ignores a late copy of such a move also at the next host', async () => {
    const { t, sent, h, s, g, all, roles, roleOf } = await running();
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    h.stop();
    g.dispatch({ type: 'MOVE' });
    await settle(...all);
    const copy = sent.filter((m) => m.kind === 'action').at(-1);
    h.setRoomRole(await roleOf('h', 'g', null, 'h'));
    h.start();
    await settle(...all);
    await roles('s', null, 'g');
    await settle(...all);
    expect(s.isHost).toBe(true);
    t.publish('c', copy);
    await settle(...all);
    expect(s.current?.moves).toBe(2);
  });

  it('sends each move once to a host whose views name no handled ids', async () => {
    const { t, h, g, all, roles, roleOf } = await running({ supported: false });
    const publish = t.publish.bind(t);
    t.publish = (channel, msg) => {
      const bare = JSON.stringify(msg, (key, value) =>
        key === 'early' || key === 'handled' ? undefined : value,
      );
      publish(channel, JSON.parse(bare));
    };
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    void g.hello();
    await settle(...all);
    for (const moves of [2, 3]) {
      g.dispatch({ type: 'MOVE' });
      for (let i = 0; i < 3; i++) void g.hello();
      await settle(...all);
      expect(h.current?.moves).toBe(moves);
    }
  });
});

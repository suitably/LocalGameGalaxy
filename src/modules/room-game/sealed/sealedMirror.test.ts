import { describe, expect, it } from 'vitest';
import { SealChannel } from './sealChannel';
import { running, settle } from './testing/sealedRoom';

describe('sealed game: who can get or send a mirror', () => {
  it('the standby host drops its mirror when the host chooses another device or none', async () => {
    const { s, h, all, roles, mirrors } = await running();
    expect(s.canContinue).toBe(true);
    await roles('h', 'g');
    expect(s.canContinue).toBe(false);
    await settle(...all);
    expect(all.map((p) => p.canContinue)).toEqual([true, false, true]);
    const before = mirrors().length;
    await roles('h', null);
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(all.map((p) => p.canContinue)).toEqual([true, false, false]);
    expect(mirrors()).toHaveLength(before);
  });

  it('a stopped peer keeps no mirror, one that is opened again does', async () => {
    const { s } = await running();
    s.start();
    expect(s.canContinue).toBe(true);
    s.stop();
    expect(s.canContinue).toBe(false);
  });

  it('a guest that says hello as the standby host cannot open the mirror', async () => {
    const { t, h, s, g, all, mirrors, known } = await running();
    const spoofed = new SealChannel(true);
    const key = await spoofed.publicKey();
    t.publish('c', { kind: 'hello', from: 's', key });
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    const { key: hostKey } = await known('h');
    for (const m of mirrors()) expect(await spoofed.openFromDevice(hostKey, m.box!)).toBeNull();
    await settle(...all);
    expect(s.canContinue).toBe(true);
    expect(g.canContinue).toBe(false);
  });

  it('the standby host ignores a mirror that the host did not seal, or that is an old one', async () => {
    const { t, h, s, g, all, pairOf, known, mirrors, roles } = await running();
    const old = mirrors()[0];
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    const forged = (from: string) => ({
      from,
      to: 's',
      channel: 'c',
      rev: 99,
      epoch: Date.now() + 1e9,
      state: { hostId: 'h', ids: ['g'], secret: 'forged', moves: 99 },
    });
    const guest = new SealChannel(true, pairOf('g'));
    const { key } = await known('s');
    for (const from of ['h', 'g']) {
      const box = await guest.sealForDevice(key, forged(from));
      t.publish('c', { kind: 'mirror', from, to: 's', box });
    }
    // The host's own box for another game.
    const host = new SealChannel(true, pairOf('h'));
    const other = await host.sealForDevice(key, { ...forged('h'), channel: 'other' });
    t.publish('c', { kind: 'mirror', from: 'h', to: 's', box: other });
    t.publish('c', old);
    await settle(...all);
    h.stop();
    await roles('s', null, 'h', 'sg');
    await settle(s, g);
    expect(s.isHost).toBe(true);
    expect(s.current).toMatchObject({ seat: 1, moves: 2 });
    expect(g.current).toMatchObject({ seat: 2, moves: 2 });
  });

  it('an unusable key in one hello does not stop the views of the others', async () => {
    const { t, h, g, all } = await running();
    t.publish('c', { kind: 'hello', from: 's', key: { kty: 'EC', crv: 'P-256', x: '!', y: '!' } });
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    await expect(h.idle()).resolves.toBeUndefined();
    expect(g.current?.moves).toBe(2);
  });

  it('a standby host that was switched off and on again asks for the game', async () => {
    const { s, all, roles } = await running();
    // The host heard nothing of it, so it has no reason to send the mirror again.
    await roles('h', null, undefined, 's');
    expect(s.canContinue).toBe(false);
    await roles('h', 's', undefined, 's');
    await settle(...all);
    expect(s.canContinue).toBe(true);
  });
});

describe('sealed game: a new host without the game', () => {
  it('leaves the running game to the old host until its player starts again', async () => {
    const { h, s, g, all, roles, roleOf } = await running();
    // No mirror can be sent: the old host does not know the key of the new one.
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([true, false, false]);
    expect(g.waitingSince).not.toBeNull();
    s.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(s.current?.moves).toBe(2);

    g.startAgain();
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([false, false, true]);
    expect(g.waitingSince).toBeNull();
    expect(g.current?.moves).toBe(0);
  });

  it('gets the game when the old host can send it later', async () => {
    const { h, g, all, roles, roleOf } = await running();
    h.setRoomRole({ ...(await roleOf('h', 'g', null, 'h')), mirrorTo: null });
    await roles('g', null, 'h', 'sg');
    await settle(...all);
    expect(g.isHost).toBe(false);
    h.setRoomRole(await roleOf('h', 'g', null, 'h'));
    await settle(...all);
    expect(g.isHost).toBe(true);
    expect(g.current?.moves).toBe(1);
    g.startAgain();
    await settle(...all);
    expect(g.current?.moves).toBe(1);
  });
});

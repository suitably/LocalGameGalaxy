import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claim, everybodyFollows, roomOf, useFakeClock } from '../testing/roomSimulation';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

beforeEach(useFakeClock);
afterEach(() => vi.useRealTimers());

describe('a newcomer', () => {
  it('gets the unchanged state at once, and the current host after a handover', async () => {
    const sim = await roomOf();
    await sim.run(5 * MINUTE);
    await sim.addDevice('emil');
    sim.open('emil');
    await sim.run(2 * SECOND);
    everybodyFollows(sim, 'anna');
    sim.page('anna').handOver('cleo');
    await sim.addDevice('frida');
    sim.open('frida');
    await sim.run(5 * SECOND);
    everybodyFollows(sim, 'cleo');
  });

  it('chooses when two devices say that they host', async () => {
    const sim = await roomOf();
    claim(sim.page('dora'));
    await sim.run(10 * SECOND);
    await sim.addDevice('emil');
    const emil = sim.open('emil');
    await sim.run(4 * SECOND);
    const { watch } = emil;
    const choice = () => (emil.room ? watch.choice(emil.room, Date.now()) : []);
    expect(choice().sort()).toEqual(['anna', 'dora']);
    await sim.run(MINUTE);
    // Nobody decides for it, and it sends no moves until then.
    expect(choice()).toHaveLength(2);
    expect(watch.isProvisional(Date.now())).toBe(true);
    emil.choose('anna');
    await sim.run(5 * SECOND);
    expect(emil.room?.hostId).toBe('anna');
    expect([choice(), watch.isProvisional(Date.now())]).toEqual([[], false]);
  });

  it('waits for the one that is left, if it cannot answer', async () => {
    const sim = await roomOf();
    claim(sim.page('dora'));
    await sim.run(10 * SECOND);
    await sim.addDevice('tv');
    const tv = sim.open('tv');
    await sim.run(30 * SECOND);
    sim.close(sim.page('dora'));
    await sim.run(50 * SECOND);
    expect(tv.room?.hostId).toBe('anna');
    expect(tv.watch.isProvisional(Date.now())).toBe(false);
  });

  it('does not believe the kept state of a page that is closed', async () => {
    const sim = await roomOf();
    for (const page of sim.pages) sim.close(page);
    await sim.addDevice('emil');
    const emil = sim.open('emil');
    for (const text of [...sim.recorded]) sim.sendText('broker', text);
    await sim.run(MINUTE);
    expect(emil.room).toBeNull();
  });
});

describe('a second page of the host', () => {
  it('does not give the room away when it met somebody else first', async () => {
    const sim = await roomOf();
    claim(sim.page('dora'));
    await sim.run(5 * SECOND);
    sim.cut.add('anna>anna');
    const second = sim.open('anna', false);
    second.watch.judge(
      null,
      sim.page('dora').room ?? never(),
      { by: 'dora', page: 'd' },
      Date.now(),
    );
    second.room = sim.page('dora').room;
    second.speak();
    await sim.run(MINUTE);
    expect(sim.page('ben').room?.hostId).toBe('anna');
    second.speak(Date.now());
    await sim.run(3 * SECOND);
    expect(sim.page('ben').mayTakeOver).toBe(false);
  });

  it('and the first one take over what the other changes', async () => {
    const sim = await roomOf();
    const first = sim.page('anna');
    const second = sim.open('anna', false);
    await sim.run(5 * SECOND);
    if (second.room) second.set({ ...second.room, gameId: 'second' });
    await sim.run(2 * SECOND);
    if (first.room) first.set({ ...first.room, status: 'in_game' });
    await sim.run(2 * SECOND);
    for (const page of sim.pages)
      expect(page.room).toMatchObject({ gameId: 'second', status: 'in_game', hostId: 'anna' });
  });

  it('agree on the newer room when one was asleep while the other went on', async () => {
    const sim = await roomOf();
    const first = sim.page('anna');
    const second = sim.open('anna', false);
    await sim.run(5 * SECOND);
    first.isSuspended = true;
    if (second.room) second.set({ ...second.room, gameId: 'newer' });
    await sim.run(MINUTE);
    first.isSuspended = false;
    first.speak();
    await sim.run(10 * SECOND);
    for (const page of sim.pages) expect(page.room).toMatchObject({ gameId: 'newer' });
  });

  it('leave the room to the older one when the newer one is closed', async () => {
    const sim = await roomOf();
    const first = sim.page('anna');
    const second = sim.open('anna', false);
    await sim.run(5 * SECOND);
    first.isSuspended = true;
    if (second.room) second.set({ ...second.room, gameId: 'newer' });
    await sim.run(5 * SECOND);
    expect(sim.page('ben').room?.gameId).toBe('newer');
    sim.close(second);
    first.isSuspended = false;
    // The others have heard its state before, and still have to take it now.
    await sim.run(25 * SECOND);
    for (const page of sim.pages) expect(page.room?.gameId).toBeUndefined();
    everybodyFollows(sim, 'anna');
  });

  it('agree on the later takeover, and the others with them', async () => {
    const sim = await roomOf();
    const first = sim.page('ben');
    const second = sim.open('ben', false);
    await sim.run(5 * SECOND);
    sim.close(sim.page('anna'));
    await sim.run(25 * SECOND);
    // Both pages take over; the first one had already hosted a later epoch.
    if (first.room) first.room = { ...first.room, hostEpoch: (first.room.hostEpoch ?? 0) + 2 };
    first.takeOver();
    second.takeOver();
    await sim.run(15 * SECOND);
    everybodyFollows(sim, 'ben');
    expect(new Set(sim.pages.map((p) => p.room?.hostEpoch)).size).toBe(1);
    expect(second.room?.hostEpoch).toBe(first.room?.hostEpoch);
  });
});

describe('a handover to somebody who hosts already', () => {
  it('brings the state that one has, also when it was heard before', async () => {
    const sim = await roomOf();
    const [anna, dora] = [sim.page('anna'), sim.page('dora')];
    dora.takeOver();
    await sim.run(3 * SECOND);
    if (anna.room) anna.set({ ...anna.room, gameId: 'of anna' });
    await sim.run(3 * SECOND);
    dora.handOver('anna');
    expect(dora.room?.gameId).toBeUndefined();
    await sim.run(10 * SECOND);
    everybodyFollows(sim, 'anna');
    expect(dora.room).toMatchObject({ gameId: 'of anna', hostEpoch: anna.room?.hostEpoch });
  });
});

const never = (): never => {
  throw new Error('no room');
};

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claim,
  everybodyFollows,
  hostsOf,
  roomOf,
  useFakeClock,
  type RoomSimulation,
} from '../testing/roomSimulation';
import type { SimPage } from '../testing/simPage';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

beforeEach(useFakeClock);
afterEach(() => vi.useRealTimers());

async function away(sim: RoomSimulation, page: SimPage, seconds: number): Promise<void> {
  page.isSuspended = true;
  await sim.run(seconds * SECOND);
  page.isSuspended = false;
}

describe('a member who claims the room all evening', () => {
  /** How long the host may be away, with and without a backup who is here. */
  for (const [seconds, backup, host] of [
    [12, null, 'anna'],
    [14, 'ben', 'anna'],
    [17, 'ben', 'anna'],
    [23, 'ben', 'ben'],
    [23, null, 'dora'],
  ] as const) {
    it(`host away for ${seconds} s, ${backup ? 'with' : 'without'} a backup`, async () => {
      const sim = await roomOf(undefined, backup);
      claim(sim.page('dora'));
      await sim.run(2 * MINUTE);
      expect(hostsOf(sim)).toEqual({ anna: 'anna', ben: 'anna', cleo: 'anna', dora: 'dora' });
      await away(sim, sim.page('anna'), seconds);
      await sim.run(15 * SECOND);
      expect(hostsOf(sim)).toMatchObject({ anna: host, cleo: host });
    });
  }

  it('is shown to the others, once', async () => {
    const sim = await roomOf();
    claim(sim.page('dora'));
    await sim.run(29 * SECOND);
    const cleo = sim.page('cleo');
    const shown = () => cleo.room && cleo.watch.rivalToShow(cleo.room, Date.now());
    expect(shown()).toBeNull();
    await sim.run(5 * SECOND);
    expect(shown()).toMatchObject({ id: 'dora' });
    cleo.watch.dismiss('dora');
    await sim.run(MINUTE);
    expect(shown()).toBeNull();
    // "Who hosts?" still knows it.
    expect(cleo.rivals).toEqual(['dora']);
    cleo.choose('dora');
    expect(cleo.room?.hostId).toBe('dora');
  });
});

describe('a host that is lost', () => {
  it('is replaced by its backup alone, anybody else only when the person says so', async () => {
    const sim = await roomOf(undefined, 'ben');
    sim.close(sim.page('anna'));
    await sim.run(30 * SECOND);
    everybodyFollows(sim, 'ben');

    const other = await roomOf();
    other.close(other.page('anna'));
    await other.run(5 * MINUTE);
    everybodyFollows(other, 'anna');
    expect(other.page('cleo').mayTakeOver).toBe(true);
    other.page('cleo').takeOver();
    await other.run(5 * SECOND);
    everybodyFollows(other, 'cleo');
  });

  it('is replaced at once when it leaves the room', async () => {
    const sim = await roomOf(undefined, 'ben');
    sim.page('anna').leave();
    await sim.run(5 * SECOND);
    everybodyFollows(sim, 'ben');
    expect(sim.page('cleo').room?.players.map((p) => p.id)).not.toContain('anna');
  });

  it('the first of two people who take over at the same time by the seats', async () => {
    const sim = await roomOf();
    sim.close(sim.page('anna'));
    await sim.run(25 * SECOND);
    sim.page('dora').takeOver();
    sim.page('cleo').takeOver();
    await sim.run(10 * SECOND);
    everybodyFollows(sim, 'cleo');
  });

  for (const minutes of [1, 60]) {
    it(`and comes back after ${minutes} min: takes the current state`, async () => {
      const sim = await roomOf(undefined, 'ben');
      const anna = sim.page('anna');
      await away(sim, anna, 30);
      const ben = sim.page('ben');
      if (ben.room) ben.set({ ...ben.room, gameId: 'since then' });
      await away(sim, anna, minutes * 60);
      await sim.run(10 * SECOND);
      everybodyFollows(sim, 'ben');
      expect(anna.room?.gameId).toBe('since then');
    }, 60_000);
  }

  it('in a room of two the newer game goes on as well', async () => {
    const sim = await roomOf(['anna', 'ben']);
    const anna = sim.page('anna');
    sim.partition([['anna'], ['ben']]);
    await sim.run(25 * SECOND);
    sim.page('ben').takeOver();
    await sim.run(2 * MINUTE);
    sim.cut.clear();
    await sim.run(10 * SECOND);
    everybodyFollows(sim, 'ben');
    expect(anna.isHost).toBe(false);
  });
});

describe('a host that was there all the time', () => {
  /** Dora and Ben lose Anna's connection, Cleo does not; Ben takes over. */
  async function split(sim: RoomSimulation, seconds: number) {
    sim.partition([
      ['anna', 'cleo'],
      ['ben', 'dora'],
    ]);
    await sim.run(seconds * SECOND);
    expect(hostsOf(sim)).toEqual({ anna: 'anna', ben: 'ben', cleo: 'anna', dora: 'ben' });
    sim.cut.clear();
    await sim.run(20 * SECOND);
  }

  it('gets the room back, once', async () => {
    const sim = await roomOf(undefined, 'ben');
    await split(sim, 40);
    everybodyFollows(sim, 'anna');
    await split(sim, 40);
    expect(hostsOf(sim)).toMatchObject({ anna: 'anna', ben: 'ben', dora: 'ben' });
    // Nobody is left without a choice.
    await sim.run(20 * SECOND);
    expect(sim.page('anna').rivals).toEqual(['ben']);
    expect(sim.page('dora').rivals).toEqual(['anna']);
  });

  it('does not get it back after more than two minutes', async () => {
    const sim = await roomOf(undefined, 'ben');
    await split(sim, 150);
    expect(hostsOf(sim)).toMatchObject({ anna: 'anna', ben: 'ben', cleo: 'anna', dora: 'ben' });
  });
});

describe('what whoever hosted leaves behind', () => {
  it('does not bind the next host: launches, names, removed players and times to come', async () => {
    const sim = await roomOf(undefined, 'ben');
    const anna = sim.page('anna');
    const future = Date.now() + 24 * 60 * MINUTE;
    const { room: known } = anna;
    if (!known) throw new Error('no room');
    anna.set({
      ...known,
      status: 'in_game',
      statusAt: future,
      players: known.players
        .filter((p) => p.id !== 'dora')
        .map((p) => (p.id === 'cleo' ? { ...p, name: 'Rude', updatedAt: future } : p)),
      left: { dora: future },
    });
    await sim.run(2 * SECOND);
    sim.close(anna);
    await sim.run(30 * SECOND);
    everybodyFollows(sim, 'ben');
    const ben = sim.page('ben');
    if (ben.room) ben.set({ ...ben.room, status: 'lobby', statusAt: Date.now() });
    sim.close(sim.page('dora'));
    const dora = sim.devices.get('dora');
    if (dora) dora.stored = null;
    sim.open('dora');
    await sim.run(10 * SECOND);
    for (const page of sim.pages) {
      expect(page.room?.status).toBe('lobby');
      expect(page.room?.players.map((p) => p.id)).toContain('dora');
    }
  });

  it('a guest on the losing side of two hosts gets the state of the winning one', async () => {
    const sim = await roomOf(undefined, 'ben');
    sim.partition([
      ['anna', 'cleo'],
      ['ben', 'dora'],
    ]);
    await sim.run(40 * SECOND);
    const ben = sim.page('ben');
    if (ben.room) ben.set({ ...ben.room, status: 'in_game', statusAt: Date.now(), gameId: 'b' });
    await sim.run(2 * SECOND);
    expect(sim.page('dora').room?.status).toBe('in_game');
    sim.cut.clear();
    await sim.run(20 * SECOND);
    everybodyFollows(sim, 'anna');
    expect(sim.page('dora').room).toMatchObject({ status: 'lobby' });
  });
});

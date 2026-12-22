import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSignKeyPair, packPublicKey, signMessage } from '../../room-game/sealed';
import { GOOD_NETWORK, RoomSimulation, useFakeClock } from '../testing/roomSimulation';
import { isPing, type SimPage } from '../testing/simPage';

beforeEach(useFakeClock);
afterEach(() => vi.useRealTimers());

/** More seeds for a longer search: `VITE_ROOM_SEEDS=200 npx vitest run src/modules/party/logic/roomProtocol`. */
const SEEDS = Number(import.meta.env.VITE_ROOM_SEEDS) || 12;
const FIRST_SEED = Number(import.meta.env.VITE_ROOM_FIRST_SEED) || 1;

const STORM_MS = 90_000;
const CALM_MS = 100_000;
const MALLORY = 'mallory';

/** What must hold at any time, whatever the network and an attacker do. */
function watchInvariants(sim: RoomSimulation, broken: string[]): void {
  const counters = new Map<SimPage, Map<string, number>>();
  /** When a page last heard each page of a player say, itself, that it hosts. */
  const heardHost = new Map<SimPage, Map<string, Map<string, number>>>();
  const signKeys = new Map<string, Set<string>>();
  sim.hooks.onPassed = (page, message, proof, isRepeat) => {
    const { by, sign, at } = proof;
    const own = signKeys.get(sign) ?? new Set();
    signKeys.set(sign, own.add(by));
    if (own.size > 1) broken.push(`one signing key counts for ${[...own].join(' and ')}`);
    const lanes = counters.get(page) ?? new Map<string, number>();
    counters.set(page, lanes);
    const lane = `${isPing(message)}|${sign}`;
    if (!isRepeat && at <= (lanes.get(lane) ?? 0)) broken.push(`${page.id}: counter of ${by}`);
    if (!isRepeat) lanes.set(lane, at);
    const heard = heardHost.get(page) ?? new Map<string, Map<string, number>>();
    heardHost.set(page, heard);
    if (!isPing(message)) return;
    const pages = heard.get(by) ?? new Map<string, number>();
    heard.set(by, pages);
    if (message.leaving === undefined && message.host.id === by) pages.set(sign, Date.now());
    else pages.delete(sign);
  };
  const changedAt = new Map<SimPage, number>();
  sim.hooks.onHostChange = (page, before, after, why) => {
    const now = Date.now();
    const lastChange = changedAt.get(page) ?? -Infinity;
    changedAt.set(page, now);
    if (why !== 'evidence' && why !== 'takeover') return;
    const old = sim.pages.find((p) => p.id === before.hostId);
    // The old host itself follows another one, or two takeovers are being settled.
    if (!old?.isHost || page.id === before.hostId || now - lastChange < 20_000) return;
    const heard = heardHost.get(page)?.get(before.hostId)?.values() ?? [];
    const silence = now - Math.max(-Infinity, ...heard);
    if (silence < 15_000)
      broken.push(`${page.id} left ${before.hostId} for ${after.hostId}, heard ${silence} ms ago`);
  };
}

/** One random thing that happens in a room. */
function disturb(sim: RoomSimulation, ids: string[]): void {
  const { random } = sim;
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
  const honest = sim.pages.filter((p) => ids.includes(p.id));
  const page = pick(honest);
  if (!page) return reopen(sim, ids);
  const dice = random();
  if (dice < 0.15) sim.partition([ids.filter(() => random() < 0.5)]);
  else if (dice < 0.25) sim.cut.add(`${pick(ids)}>${pick(ids)}`);
  else if (dice < 0.45) sim.cut.clear();
  else if (dice < 0.6) page.isSuspended = !page.isSuspended;
  else if (dice < 0.75) sim.close(page);
  else if (dice < 0.8 && honest.filter((p) => p.id === page.id).length < 2)
    sim.open(page.id, false);
  else if (dice < 0.9) honest.find((p) => p.isHost && !p.isSuspended)?.handOver(pick(ids));
  else page.leave();
  // Nobody stays without a page.
  if (random() < 0.5) reopen(sim, ids);
}

function reopen(sim: RoomSimulation, ids: string[]): void {
  for (const id of ids) if (!sim.pages.some((p) => p.id === id)) sim.open(id);
}

/** People press "take over hosting" sooner or later when it is offered. */
function actAsPeople(sim: RoomSimulation, ids: string[]): void {
  for (const page of sim.pages)
    if (ids.includes(page.id) && !page.isSuspended && page.mayTakeOver && sim.random() < 0.01)
      page.takeOver();
}

/** A state both sides must agree on, without the times that only say when it was written. */
const contentOf = (page: SimPage) => ({
  host: page.room?.hostId,
  epoch: page.room?.hostEpoch,
  status: page.room?.status,
  game: page.room?.gameId,
  players: page.room?.players.map((p) => [p.id, p.slot]).sort(),
});

/** After the network was whole for a while. */
function checkAgreement(sim: RoomSimulation, ids: string[]): string[] {
  const problems: string[] = [];
  const pages = sim.pages.filter((p) => ids.includes(p.id));
  const hosts = [...new Set(pages.filter((p) => p.isHost).map((p) => p.id))];
  if (hosts.length === 0) {
    // When everybody who was in the room left it, it is gone.
    const members = pages.filter((p) => p.room?.players.some((player) => player.id === p.id));
    return members.map((p) => `nobody hosts, but ${p.id} is still in the room`);
  }
  for (const page of pages) {
    const host = pages.find((p) => p.id === page.room?.hostId && p.isHost);
    if (!host) problems.push(`${page.id} follows ${page.room?.hostId}, who does not host`);
    else if (JSON.stringify(contentOf(page)) !== JSON.stringify(contentOf(host)))
      problems.push(`${page.id} has another state than its host ${host.id}`);
    for (const other of hosts)
      if (![page.id, page.room?.hostId].includes(other) && !page.rivals.includes(other))
        problems.push(`${page.id} follows ${page.room?.hostId} and does not show ${other}`);
  }
  return problems;
}

/** A member with a modified app: replays everything, signs with own keys, invents signing keys. */
async function attacker(sim: RoomSimulation, ids: string[]): Promise<() => Promise<void>> {
  const { random } = sim;
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
  const page = sim.open(MALLORY);
  const invented = await generateSignKeyPair();
  const sign = await packPublicKey(invented.publicKey);
  const seals = new Map<string, string>();
  for (const id of ids) {
    const keyPair = sim.devices.get(id)?.keyPair;
    if (keyPair) seals.set(id, await packPublicKey(keyPair.publicKey));
  }
  return async () => {
    if (random() > 0.05) return;
    const dice = random();
    const victim = pick(ids);
    const { room } = pick(sim.pages);
    if (dice < 0.5) sim.sendText(MALLORY, pick(sim.recorded));
    else if (dice < 0.75 && room) {
      // Says all evening that it hosts.
      const hostEpoch = (room.hostEpoch ?? 0) + 1;
      const claim = { ...room, hostId: MALLORY, hostEpoch, status: 'in_game' as const };
      page.room = claim;
      page.line.publish(claim);
      page.speak();
    } else if (room) {
      const forged = { ...room, status: 'in_game' as const, gameId: 'forged' };
      const by = { by: victim, seal: seals.get(victim) ?? '', sign, at: 1_000_000 };
      const message = await signMessage('party', forged, invented.privateKey, by);
      sim.sendText(MALLORY, JSON.stringify(message));
    }
  };
}

describe('a room through a bad evening (ADR-0017)', () => {
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEEDS; seed++) {
    const hasAttacker = seed % 2 === 0;
    it(`seed ${seed}${hasAttacker ? ', with an attacker' : ''}`, async () => {
      const sim = new RoomSimulation(seed);
      const { random } = sim;
      const ids = ['anna', 'ben', 'cleo', 'dora', 'emil'].slice(0, 3 + (seed % 3));
      const broken: string[] = [];
      watchInvariants(sim, broken);
      await sim.openRoom(ids, random() < 0.5 ? 'ben' : null);
      if (hasAttacker) await sim.addDevice(MALLORY);
      const attack = hasAttacker ? await attacker(sim, ids) : () => {};

      sim.faults = { loss: 0.15 * random(), duplicates: 0.1, maxDelayMs: 1500 };
      await sim.run(STORM_MS, async () => {
        await attack();
        actAsPeople(sim, ids);
        if (random() < 0.012) disturb(sim, ids);
        const host = sim.pages.find((p) => p.isHost && !p.isSuspended && ids.includes(p.id));
        if (host?.room && random() < 0.01) host.set({ ...host.room, gameId: `g${Date.now()}` });
      });

      // The network is whole again, and everybody is back.
      sim.faults = GOOD_NETWORK;
      sim.cut.clear();
      for (const page of sim.pages) page.isSuspended = false;
      if (hasAttacker) sim.close(sim.page(MALLORY));
      reopen(sim, ids);
      await sim.run(CALM_MS, () => actAsPeople(sim, ids));

      expect(broken).toEqual([]);
      expect(checkAgreement(sim, ids)).toEqual([]);
    }, 60_000);
  }
});

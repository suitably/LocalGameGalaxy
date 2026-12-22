/**
 * A whole party room on a fake network, for the tests of the protocol of ADR-0017.
 *
 * Time is faked; loss, delay, partitions and what people do come from a seed.
 */
import { expect, vi } from 'vitest';
import { generateSealKeyPair } from '../../room-game/sealed';
import { randomFrom } from './random';
import { ROOM, SimPage, playerOf, type OnWire, type SimDevice, type SimHooks } from './simPage';

const STEP_MS = 100;

interface InFlight {
  at: number;
  to: SimPage;
  text: string;
}

interface NetworkFaults {
  loss: number;
  duplicates: number;
  maxDelayMs: number;
}

export const GOOD_NETWORK: NetworkFaults = { loss: 0, duplicates: 0, maxDelayMs: 150 };

export class RoomSimulation {
  readonly random: () => number;
  readonly devices = new Map<string, SimDevice>();
  readonly hooks: SimHooks = {};
  pages: SimPage[] = [];
  faults = GOOD_NETWORK;
  /** Directed links that carry nothing, as `from>to`. */
  readonly cut = new Set<string>();
  /** Everything that was ever sent, for an attacker who records. */
  readonly recorded: string[] = [];
  private inFlight: InFlight[] = [];
  /** What was sent in this step, by page. */
  private readonly outbox = new Map<SimPage, string[]>();

  constructor(seed: number) {
    this.random = randomFrom(seed);
  }

  async addDevice(id: string): Promise<SimDevice> {
    const keyPair = await generateSealKeyPair();
    const device: SimDevice = { id, keyPair, keys: new Map(), stored: null, aliveAt: undefined };
    this.devices.set(id, device);
    return device;
  }

  /** Opens a page: with the stored room after a reload, without it as a second one. */
  open(id: string, isReload = true): SimPage {
    const device = this.devices.get(id);
    if (!device) throw new Error(`no device ${id}`);
    const page = new SimPage(this, device, isReload ? device.stored : null);
    this.pages.push(page);
    return page;
  }

  close(page: SimPage): void {
    page.close();
    this.pages = this.pages.filter((p) => p !== page);
  }

  page(id: string): SimPage {
    const page = this.pages.find((p) => p.id === id);
    if (!page) throw new Error(`${id} has no page`);
    return page;
  }

  send(from: SimPage, message: OnWire): void {
    if (from.isClosed || from.isSuspended) return;
    const text = JSON.stringify(message);
    this.outbox.set(from, [...(this.outbox.get(from) ?? []), text]);
  }

  /** In the order of the pages, not in that of their signatures, so a seed always runs alike. */
  private flush(): void {
    for (const page of this.pages)
      for (const text of this.outbox.get(page) ?? []) this.sendText(page.id, text, page);
    this.outbox.clear();
  }

  sendText(fromId: string, text: string, from?: SimPage): void {
    this.recorded.push(text);
    const { loss, duplicates, maxDelayMs } = this.faults;
    for (const to of this.pages) {
      if (to === from || this.cut.has(`${fromId}>${to.id}`)) continue;
      const copies = this.random() < duplicates ? 2 : 1;
      for (let i = 0; i < copies; i++)
        if (this.random() >= loss)
          this.inFlight.push({ at: Date.now() + this.random() * maxDelayMs, to, text });
    }
  }

  /** Only devices of the same group hear each other. */
  partition(groups: string[][]): void {
    const groupOf = (id: string) => groups.findIndex((g) => g.includes(id));
    for (const a of this.devices.keys())
      for (const b of this.devices.keys()) if (groupOf(a) !== groupOf(b)) this.cut.add(`${a}>${b}`);
  }

  /** Lets `ms` pass; `each` is called once per step. */
  async run(ms: number, each: () => void | Promise<void> = () => {}): Promise<void> {
    for (let passed = 0; passed < ms; passed += STEP_MS) {
      vi.advanceTimersByTime(STEP_MS);
      const now = Date.now();
      const due = this.inFlight.filter((m) => m.at <= now).sort((a, b) => a.at - b.at);
      this.inFlight = this.inFlight.filter((m) => m.at > now);
      for (const { to, text } of due)
        if (!to.isSuspended) to.line.receive(JSON.parse(text) as OnWire);
      for (const page of [...this.pages]) if (!page.isSuspended) page.tick(now);
      await each();
      await Promise.all(this.pages.map((p) => p.line.idle()));
      this.flush();
      for (const page of this.pages) if (page.isLeaving) this.close(page);
    }
  }

  /** Opens a room with everybody in it: the first one hosts and names `backup`. */
  async openRoom(ids: string[], backup: string | null = null): Promise<void> {
    for (const id of ids) await this.addDevice(id);
    const [hostId] = ids;
    const now = Date.now();
    const hostEpoch = Math.floor(now / 1000);
    const host = this.open(hostId);
    host.set({
      roomId: ROOM,
      hostId,
      hostEpoch,
      status: 'lobby',
      activeGame: null,
      players: [{ ...playerOf(hostId), isHost: true }],
      standby: { id: backup, epoch: hostEpoch, at: now },
      updatedAt: now,
    });
    host.speak();
    for (const id of ids.slice(1)) this.open(id);
    await this.run(10_000);
  }
}

/** Faked timers and clock, for `beforeEach`. */
export function useFakeClock(): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-12-22T20:00:00Z'));
}

/** Whom each player follows. */
export const hostsOf = (sim: RoomSimulation): Record<string, string | undefined> =>
  Object.fromEntries(sim.pages.map((p) => [p.id, p.room?.hostId]));

export const everybodyFollows = (sim: RoomSimulation, id: string): void =>
  expect(hostsOf(sim)).toEqual(Object.fromEntries(sim.pages.map((p) => [p.id, id])));

/** A room whose first player hosts. */
export async function roomOf(
  ids = ['anna', 'ben', 'cleo', 'dora'],
  backup: string | null = null,
): Promise<RoomSimulation> {
  const sim = new RoomSimulation(7);
  await sim.openRoom(ids, backup);
  everybodyFollows(sim, ids[0]);
  return sim;
}

/** Takes the room as `page`, whatever the others think: what a modified app can do. */
export function claim(page: SimPage): void {
  const { room } = page;
  if (!room) throw new Error('no room');
  const replaces = { id: room.hostId, epoch: room.hostEpoch ?? 0 };
  page.set({ ...room, hostId: page.id, hostEpoch: replaces.epoch + 1, replaces });
  page.speak();
}

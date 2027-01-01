/**
 * Several phones in one test, one open at a time [ID: MODULES-SYNC-TEST-PHONES]
 *
 * Each phone keeps its own IndexedDB and local storage. Opening the app on a phone closes it on
 * the others and loads every module anew, as a started app does. The phones share `fakeBroker`,
 * which keeps retained messages. Needs `// @vitest-environment happy-dom`.
 */
import { act } from 'react';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { expect, vi } from 'vitest';
import { STORAGE_PREFIXES } from '../../../lib/storageKeys';
import type { MqttMailboxService } from '../MqttMailboxService';
import { fakeBroker, fakeMqttModule } from './fakeMqttBroker';

/** Waits in short steps until the app shows or did something: React shows changes after each `act`. */
export async function until(condition: () => boolean | Promise<boolean>, ms = 6000) {
  const end = Date.now() + ms;
  while (!(await condition()) && Date.now() < end) {
    await act(() => new Promise<void>((done) => setTimeout(done, 25)));
  }
  expect(await condition()).toBe(true);
}

const MARKER = 'marker';

/**
 * Before checking that the open app sent nothing (more): ends when all it was going to send because
 * of what it received or did so far is out. No waiting time: `readAgain` takes the steps with which
 * the app reads its state before it sends it. Begun later, they end later, and so does the marker
 * published after them, which is not counted.
 */
export async function untilAllSent<T>(
  mailbox: Pick<MqttMailboxService<T>, 'publish'>,
  readAgain: () => Promise<T>,
) {
  await act(() => fakeBroker.idle());
  await act(async () => void (await mailbox.publish(MARKER, await readAgain())));
  fakeBroker.published = fakeBroker.published.filter(({ topic }) => !topic.endsWith(`/${MARKER}`));
}

interface PhoneMemory {
  idb: IDBFactory;
  local: Storage;
}

export class TestPhones {
  private readonly memories = new Map<string, PhoneMemory>();

  constructor() {
    fakeBroker.reset();
    fakeBroker.live = true;
  }

  /** Starts the app on this phone; `load` imports the modules the test needs. */
  async open<M>(phone: string, load: () => Promise<M>): Promise<M> {
    this.close();
    const memory = this.memories.get(phone) ?? { idb: new IDBFactory(), local: new Storage() };
    this.memories.set(phone, memory);
    // Not stubbed: a message that arrives while a test ends still finds them.
    const globals = {
      indexedDB: memory.idb,
      localStorage: memory.local,
      sessionStorage: new Storage(),
      IDBKeyRange,
    };
    for (const [name, value] of Object.entries(globals)) {
      for (const scope of [globalThis, window]) {
        Object.defineProperty(scope, name, { value, configurable: true, writable: true });
      }
    }
    memory.local.setItem(`${STORAGE_PREFIXES.ROOM_KEY}${MARKER}`, 'A'.repeat(43)); // else not sent
    vi.resetModules();
    vi.doMock('mqtt', () => fakeMqttModule);
    return load();
  }

  /** Changes what a closed phone has in local storage. */
  store(phone: string, key: string, value: string): void {
    this.memories.get(phone)!.local.setItem(key, value);
  }

  /** Closes the app: its connection ends, what it stored stays on the phone. */
  close(): void {
    fakeBroker.clients = [];
  }
}

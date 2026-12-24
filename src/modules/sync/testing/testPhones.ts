/**
 * Several phones in one test, one open at a time [ID: MODULES-SYNC-TEST-PHONES]
 *
 * Each phone keeps its own IndexedDB and local storage. Opening the app on a phone closes it on
 * the others and loads every module anew, as a started app does. The phones share `fakeBroker`,
 * which keeps retained messages. Needs `// @vitest-environment happy-dom`.
 */
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { vi } from 'vitest';
import { fakeBroker, fakeMqttModule } from './fakeMqttBroker';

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

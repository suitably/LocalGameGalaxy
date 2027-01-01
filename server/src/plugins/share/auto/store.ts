import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../../plugins/melodiq/services/stateDir';
import { readStateFile, writeStateFile } from '../stateFile';
import type { AutoItem } from './logic';

/** The setting and the queue, in `share-auto.json`, so that they survive a restart. */
export interface AutoState {
  enabled: boolean;
  paused: boolean;
  /** The chosen device; null: the only one that can separate. */
  hostId: string | null;
  items: AutoItem[];
  /** Songs the owner or their download took out: not queued again until somebody asks. */
  excluded: string[];
}

const isItem = (value: unknown): value is AutoItem => {
  const item = value as Partial<AutoItem> | null;
  return typeof item?.songId === 'string' && typeof item.addedAt === 'number';
};

export class AutoStore {
  constructor(private readonly dir: () => string = melodiqStateDir) {}

  private file(): string {
    return path.join(this.dir(), 'share-auto.json');
  }

  read(): AutoState {
    const raw = readStateFile(this.file());
    return {
      enabled: raw.enabled === true,
      paused: raw.paused === true,
      hostId: typeof raw.hostId === 'string' ? raw.hostId : null,
      items: Array.isArray(raw.items) ? raw.items.filter(isItem) : [],
      excluded: Array.isArray(raw.excluded)
        ? raw.excluded.filter((id): id is string => typeof id === 'string')
        : [],
    };
  }

  /** Reads, changes and writes in one go; writes only what differs. */
  update(change: (state: AutoState) => Partial<AutoState>): AutoState {
    const before = this.read();
    const next = { ...before, ...change(before) };
    if (JSON.stringify(next) !== JSON.stringify(before)) writeStateFile(this.file(), next);
    return next;
  }
}

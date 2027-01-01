import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../../plugins/melodiq/services/stateDir';
import { readStateFile, writeStateFile } from '../stateFile';
import type { ProcessType } from './types';

type TaskState =
  'sending' | 'queued' | 'running' | 'fetching' | 'cancelling' | 'done' | 'failed' | 'cancelled';

/** What this server asked another one to do with one of its songs, in `share-tasks.json`. */
export interface ProcessTask {
  type: ProcessType;
  songId: string;
  title: string;
  artist: string;
  hostId: string;
  hostName: string;
  /** The request on the other server; null until it was made. */
  requestId: string | null;
  recordingHash: string | null;
  state: TaskState;
  /** The other server does not answer; this one asks again later. */
  unreachable: boolean;
  progress: number;
  bytesDone: number;
  bytesTotal: number;
  error: string | null;
  /** It failed because the other server had no room. */
  busy?: boolean;
}

export const isEnded = (task: ProcessTask): boolean =>
  task.state === 'done' || task.state === 'failed' || task.state === 'cancelled';

const isTask = (value: unknown): value is ProcessTask => {
  const t = value as Partial<ProcessTask> | null;
  return [t?.songId, t?.hostId, t?.state].every((v) => typeof v === 'string');
};

/** Ended tasks kept for the list, newest last. */
const ENDED_KEPT = 20;

export class TaskStore {
  constructor(private readonly dir: () => string = melodiqStateDir) {}

  private file(): string {
    return path.join(this.dir(), 'share-tasks.json');
  }

  list(): ProcessTask[] {
    const raw = readStateFile(this.file());
    return Array.isArray(raw.tasks) ? raw.tasks.filter(isTask) : [];
  }

  remove(songId: string): void {
    writeStateFile(this.file(), { tasks: this.list().filter((t) => t.songId !== songId) });
  }

  /** One task per song. */
  save(task: ProcessTask): void {
    const others = this.list().filter((t) => t.songId !== task.songId);
    const ended = others.filter(isEnded);
    const tasks = [
      ...others.filter((t) => !isEnded(t)),
      ...ended.slice(Math.max(0, ended.length - ENDED_KEPT)),
      task,
    ];
    writeStateFile(this.file(), { tasks });
  }
}

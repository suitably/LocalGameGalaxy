import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../../plugins/melodiq/services/stateDir';
import { readStateFile, writeStateFile } from '../stateFile';
import type { ProcessRequestBody } from './types';

/** A request of a remembered device, in `share-process.json`, so that it survives a restart. */
export interface ProcessRecord {
  id: string;
  grantId: string;
  body: ProcessRequestBody;
  /** The hidden folder the upload goes to; null once there is nothing to upload. */
  staging: string | null;
  /** The `.txt` of the song of this server that is processed. */
  txtPath: string | null;
  jobId: string | null;
  /** Why it failed before or without a job. */
  error: string | null;
  cancelled: boolean;
  updatedAt: number;
}

const isRecord = (value: unknown): value is ProcessRecord => {
  const r = value as Partial<ProcessRecord> | null;
  return (
    typeof r?.id === 'string' &&
    typeof r.grantId === 'string' &&
    typeof r.updatedAt === 'number' &&
    typeof r.body?.recording === 'string' &&
    Array.isArray(r.body.files)
  );
};

export class ProcessRecords {
  constructor(private readonly dir: () => string = melodiqStateDir) {}

  private file(): string {
    return path.join(this.dir(), 'share-process.json');
  }

  list(): ProcessRecord[] {
    const raw = readStateFile(this.file());
    return Array.isArray(raw.requests) ? raw.requests.filter(isRecord) : [];
  }

  get(id: string): ProcessRecord | null {
    return this.list().find((r) => r.id === id) ?? null;
  }

  save(record: ProcessRecord): void {
    const others = this.list().filter((r) => r.id !== record.id);
    writeStateFile(this.file(), { requests: [...others, record] });
  }

  remove(ids: string[]): void {
    if (ids.length === 0) return;
    writeStateFile(this.file(), { requests: this.list().filter((r) => !ids.includes(r.id)) });
  }
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../../../core/types';
import { withKeyLock } from '../../../utils/keyedLock';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../../plugins/melodiq/services/scanner';
import { checkIsInstalled } from '../../../plugins/melodiq/services/separator';
import { songCreationRoot } from '../../../plugins/melodiq/services/songFolder';
import { importSong } from './importSong';
import { cancelSeparation, openJobFor, queueSeparation } from './jobs';
import { songsWithRecording, stemsOf } from './recording';
import { ProcessRecords, type ProcessRecord } from './records';
import { receiveFile, type ReceiveResult } from './upload';
import { isOpen, viewOf } from './view';
import type { ProcessCapability, ProcessRequestBody, ProcessRequestView } from './types';

/** An answer the asking server shows to its owner. */
export class ProcessRefusal extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 413 | 429,
  ) {
    super(message);
  }
}

/** Asked inside the lock: the caller's right may have ended since the request came in. */
type StillAllowed = () => boolean;

const mustStillBeAllowed = (allowed: StillAllowed): void => {
  if (!allowed()) throw new ProcessRefusal('This device may not do that here any more.', 409);
};

export interface ProcessOptions {
  records?: ProcessRecords;
  isInstalled?: () => Promise<boolean>;
  /** Largest upload of one request (default 400 MiB). */
  maxBytes?: number;
  /** Requests that may be open at once, over all devices (default 3). */
  maxOpen?: number;
  now?: () => number;
}

const MIB = 1024 * 1024;
const UPLOAD_IDLE_MS = 30 * 60 * 1000;
const ENDED_KEPT_MS = 24 * 60 * 60 * 1000;
/** Asking for the installation starts two programs: not on every request. */
const INSTALLED_FOR_MS = 60_000;

/**
 * The processing side (ADR-0015 decision 4, scope `process`): takes a song of a remembered device
 * into this library, unless the same recording is here, and has the separation queue make its
 * stems. Every method takes the grant; a device sees and ends only its own requests.
 */
export class ProcessService {
  private readonly records: ProcessRecords;
  private readonly now: () => number;
  private readonly maxBytes: number;
  private readonly maxOpen: number;
  private installed: { value: boolean; at: number } | null = null;

  constructor(private readonly options: ProcessOptions = {}) {
    this.records = options.records ?? new ProcessRecords();
    this.now = options.now ?? Date.now;
    this.maxBytes = options.maxBytes ?? 400 * MIB;
    this.maxOpen = options.maxOpen ?? 3;
  }

  private async isInstalled(): Promise<boolean> {
    if (!this.installed || this.now() - this.installed.at > INSTALLED_FOR_MS) {
      const value = await (this.options.isInstalled ?? checkIsInstalled)();
      this.installed = { value, at: this.now() };
    }
    return this.installed.value;
  }

  async capability(allowed: boolean): Promise<ProcessCapability> {
    let reason: ProcessCapability['reason'] = null;
    if (!allowed) reason = 'not_allowed';
    else if (!(await this.isInstalled())) reason = 'not_installed';
    else if (!songCreationRoot()) reason = 'no_library';
    return { available: reason === null, reason, types: ['separate'], maxBytes: this.maxBytes };
  }

  /** One change at a time: two requests must not take the last place or one folder name. */
  private locked<T>(work: () => Promise<T> | T): Promise<T> {
    return withKeyLock('share-process', async () => work());
  }

  /** Forgets abandoned uploads and old requests. */
  private sweep(): void {
    const age = (r: ProcessRecord) => this.now() - r.updatedAt;
    const gone = this.records
      .list()
      .filter((r) => (r.staging ? age(r) > UPLOAD_IDLE_MS : !isOpen(r) && age(r) > ENDED_KEPT_MS));
    for (const record of gone) this.discard(record);
    this.records.remove(gone.map((r) => r.id));
  }

  private discard(record: ProcessRecord): void {
    if (record.staging) fs.rmSync(record.staging, { recursive: true, force: true });
  }

  private save(record: ProcessRecord): ProcessRequestView {
    this.records.save({ ...record, updatedAt: this.now() });
    return viewOf(record);
  }

  create(
    grantId: string,
    body: ProcessRequestBody,
    allowed: StillAllowed = () => true,
  ): Promise<ProcessRequestView> {
    return this.locked(async () => {
      mustStillBeAllowed(allowed);
      this.sweep();
      const recording = body.files.find((f) => f.name === body.recording);
      if (!recording) throw new ProcessRefusal('The recording is missing.', 400);
      // the same request again (a lost answer, a restart on the other side) is the same one
      const same = this.records
        .list()
        .find(
          (r) =>
            r.grantId === grantId &&
            r.body.files.some(
              (f) => f.name === r.body.recording && f.sha256 === recording.sha256,
            ) &&
            isOpen(r),
        );
      if (same) return viewOf(same);

      const record: ProcessRecord = {
        id: crypto.randomUUID(),
        grantId,
        body,
        staging: null,
        txtPath: null,
        jobId: null,
        error: null,
        cancelled: false,
        updatedAt: this.now(),
      };
      const songs = await songsWithRecording(getSongCache(), recording);
      // hashing takes a while
      mustStillBeAllowed(allowed);
      const done = songs.find((s) => stemsOf(s) && !openJobFor(s));
      if (done) return this.save({ ...record, txtPath: done.txtPath });

      const { reason } = await this.capability(true);
      if (reason) {
        throw new ProcessRefusal(
          reason === 'not_installed'
            ? 'Vocal separation is not installed on the other device.'
            : 'The other device has no library folder for songs.',
          409,
        );
      }
      const size = body.files.reduce((sum, f) => sum + f.size, 0);
      if (songs.length === 0 && size > this.maxBytes) {
        throw new ProcessRefusal(
          `The song is too large: at most ${Math.floor(this.maxBytes / MIB)} MB.`,
          413,
        );
      }
      if (this.records.list().filter(isOpen).length >= this.maxOpen) {
        throw new ProcessRefusal('The other device is busy: try again later.', 429);
      }
      if (songs.length > 0) return this.save(this.queue(record, songs[0]));
      const root = songCreationRoot() as string;
      return this.save({ ...record, staging: path.join(root, `.process-${record.id}`) });
    });
  }

  private queue(record: ProcessRecord, song: Song): ProcessRecord {
    const jobId = openJobFor(song)?.jobId ?? queueSeparation(song, record.grantId);
    const error = jobId ? null : 'The separation could not be started.';
    return { ...record, staging: null, txtPath: song.txtPath, jobId, error };
  }

  private own(grantId: string, id: string): ProcessRecord {
    const record = this.records.get(id);
    if (!record || record.grantId !== grantId) {
      throw new ProcessRefusal('Request not found', 404);
    }
    return record;
  }

  status(grantId: string, id: string): ProcessRequestView {
    return viewOf(this.own(grantId, id));
  }

  async receive(
    grantId: string,
    id: string,
    name: string,
    body: ReadableStream<Uint8Array> | null,
    allowed: StillAllowed = () => true,
  ): Promise<ReceiveResult> {
    const record = this.own(grantId, id);
    const file = record.body.files.find((f) => f.name === name);
    if (!record.staging || record.cancelled || !file) {
      throw new ProcessRefusal('This file is not expected.', 409);
    }
    const result = await receiveFile(record.staging, file, body);
    await this.locked(() => {
      const current = this.records.get(id);
      // cancelled while the file arrived: nothing of it stays
      if (current && !current.cancelled && allowed()) this.save(current);
      else this.discard(record);
    });
    return result;
  }

  /** Imports the uploaded song and queues its separation. */
  start(
    grantId: string,
    id: string,
    allowed: StillAllowed = () => true,
  ): Promise<ProcessRequestView> {
    return this.locked(async () => {
      mustStillBeAllowed(allowed);
      const record = this.own(grantId, id);
      const view = viewOf(record);
      if (view.state !== 'upload' || !record.staging) return view;
      if (view.missing.length > 0) throw new ProcessRefusal('Files are still missing.', 409);
      const root = songCreationRoot();
      if (!root) throw new ProcessRefusal('The other device has no library folder for songs.', 409);
      const song = await importSong(root, record.staging, record.body);
      if (typeof song === 'string') {
        this.discard(record);
        return this.save({ ...record, staging: null, error: song });
      }
      return this.save(this.queue(record, song));
    });
  }

  private end(record: ProcessRecord): ProcessRequestView {
    if (!isOpen(record)) return viewOf(record);
    this.discard(record);
    const view = this.save({ ...record, staging: null, cancelled: true });
    const shared = this.records.list().some((r) => r.jobId === record.jobId && isOpen(r));
    if (record.jobId && !shared) cancelSeparation(record.jobId);
    return view;
  }

  cancel(grantId: string, id: string): Promise<ProcessRequestView> {
    return this.locked(() => this.end(this.own(grantId, id)));
  }

  /** The device may not ask any more (scope removed or grant revoked): its requests end. */
  endGrant(grantId: string): Promise<void> {
    return this.locked(() => {
      const mine = this.records.list().filter((r) => r.grantId === grantId);
      for (const record of mine) this.end(record);
    });
  }
}

export const processService = new ProcessService();

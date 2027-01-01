import fs from 'node:fs';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { writeFileAtomic } from '../../../utils/atomicWrite';
import { isInsideDir } from '../../../utils/helpers';
import { serverStateDir } from '../../../core/stateDir';

/**
 * How long each audio file is, kept between scans and restarts: an MP3 without a Xing/Info header
 * has to be read completely to know it (#2592). Only a cache; without a usable file the audio is
 * parsed again. [ID: SERVER-MELODIQ-AUDIO-DURATIONS]
 */

const DURATIONS_FILE = 'melodiq-durations.json';
const VERSION = 1;

interface KnownDuration {
  size: number;
  mtimeMs: number;
  /** Seconds; 0 when the file does not tell. */
  duration: number;
}

const isKnownDuration = (value: unknown): value is KnownDuration => {
  if (!value || typeof value !== 'object') return false;
  const { size, mtimeMs, duration } = value as Partial<KnownDuration>;
  return [size, mtimeMs, duration].every((n) => Number.isFinite(n));
};

class AudioDurations {
  private known: Map<string, KnownDuration> | null = null;
  /** The files asked for since the last scan began. */
  private readonly used = new Set<string>();
  private unsaved = false;

  constructor(private readonly dir: () => string = serverStateDir) {}

  private file(): string {
    return path.join(this.dir(), DURATIONS_FILE);
  }

  private load(): Map<string, KnownDuration> {
    if (this.known) return this.known;
    this.known = new Map();
    try {
      const raw = JSON.parse(fs.readFileSync(this.file(), 'utf-8')) as {
        version?: unknown;
        files?: unknown;
      } | null;
      if (raw?.version === VERSION && raw.files && typeof raw.files === 'object') {
        for (const [file, entry] of Object.entries(raw.files)) {
          if (isKnownDuration(entry)) this.known.set(file, entry);
        }
      }
    } catch (e: unknown) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn(
          '[Scanner] Ignoring unreadable',
          DURATIONS_FILE,
          e instanceof Error ? e.message : e,
        );
    }
    return this.known;
  }

  /** The length of an audio file in seconds; 0 when it is missing, a link or does not tell. */
  async read(file: string): Promise<number> {
    try {
      // before parsing: a file that changes meanwhile does not match its entry and is parsed again
      const { size, mtimeMs } = await fs.promises.stat(file);
      const known = this.load();
      this.used.add(file);
      const entry = known.get(file);
      if (entry && entry.size === size && entry.mtimeMs === mtimeMs) return entry.duration;
      const { format } = await parseFile(file, { duration: true, skipCovers: true });
      const duration = format.duration || 0;
      known.set(file, { size, mtimeMs, duration });
      this.unsaved = true;
      return duration;
    } catch {
      // not kept: the disk may only have failed this time
      return 0;
    }
  }

  /** Call it before a scan of the whole library. */
  startScan(): void {
    this.used.clear();
  }

  /**
   * Forgets the files nobody asked for since `startScan` and saves the rest. Those in
   * `emptyLibraries` stay: a library without any song is more likely a drive that is not mounted.
   */
  async endScan(emptyLibraries: string[]): Promise<void> {
    const known = this.load();
    const empty = emptyLibraries.map((dir) => path.resolve(dir));
    for (const file of known.keys()) {
      if (this.used.has(file) || empty.some((dir) => isInsideDir(file, dir))) continue;
      known.delete(file);
      this.unsaved = true;
    }
    if (!this.unsaved) return;
    this.unsaved = false;
    try {
      const data = { version: VERSION, files: Object.fromEntries(known) };
      await fs.promises.mkdir(this.dir(), { recursive: true });
      await writeFileAtomic(this.file(), JSON.stringify(data));
    } catch (e: unknown) {
      this.unsaved = true;
      console.warn('[Scanner] Could not save', DURATIONS_FILE, e instanceof Error ? e.message : e);
    }
  }
}

export const audioDurations = new AudioDurations();

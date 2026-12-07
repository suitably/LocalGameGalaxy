/** A failed vocal separation on the companion server (#944). */
export interface SeparationFailure {
  /** `out-of-memory`: the system killed audio-separator (SIGKILL, mostly the OOM killer). */
  reason: 'out-of-memory' | 'failed';
  /** The server's English error text. */
  message: string;
}

/** The separator job fields this file reads (see `DownloadJob` in `hooks/useDownloads.ts`). */
interface SeparatorJobLike {
  songId?: string;
  type?: string;
  status: 'pending' | 'running' | 'done' | 'error';
  error: string | null;
  failure?: unknown;
}

/** A failure from server JSON, or undefined when the value is not one. */
export function parseSeparationFailure(raw: unknown): SeparationFailure | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { reason, message } = raw as Record<string, unknown>;
  if (typeof message !== 'string') return undefined;
  return { reason: reason === 'out-of-memory' ? 'out-of-memory' : 'failed', message };
}

/**
 * The separation failure to show for a song: none while a separation runs; else the newest
 * separation job of this session decides (failed → its failure, done → none); else the failure
 * the server stored with the song (it outlives restarts and is dropped once stems exist).
 */
export function currentSeparationFailure(
  song: { id: string; separationFailure?: SeparationFailure } | null | undefined,
  jobs: readonly SeparatorJobLike[],
): SeparationFailure | null {
  if (!song) return null;
  const songJobs = jobs.filter((j) => j.songId === song.id && j.type === 'separate');
  if (songJobs.some((j) => j.status === 'pending' || j.status === 'running')) return null;
  const last = songJobs.at(-1);
  if (last?.status === 'error') {
    return parseSeparationFailure(last.failure) ?? { reason: 'failed', message: last.error ?? '' };
  }
  if (last?.status === 'done') return null;
  return song.separationFailure ?? null;
}

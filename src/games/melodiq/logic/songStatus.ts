/** Fields of a library song or search result that status and cover logic look at. */
export interface CoverSource {
  hasCover?: boolean;
  cover?: unknown;
  coverThumbnail?: unknown;
}

/** Song fields a background job can be matched against. */
export interface JobMatchSong {
  id?: string;
  jobId?: string;
  txtPath?: string;
  usdbId?: number | string;
}

/** Job fields the matching and labels need. */
export interface JobLike {
  jobId?: string;
  songId?: string;
  safeName?: string;
  usdbId?: string | number | null;
  type?: string;
  status: string;
  progress: number;
}

export type AiJobKind = 'full-sync' | 'separate';

/** The AI job kind of a job type, or null for downloads and other jobs. */
export function aiJobKind(activeJobType: string | undefined): AiJobKind | null {
  return activeJobType === 'full-sync' || activeJobType === 'separate' ? activeJobType : null;
}

/** Translation key of the progress label for a running job or download. */
export function jobLabelKey(activeJobType: string | undefined, isDownloading?: boolean): string {
  const kind = aiJobKind(activeJobType);
  if (kind === 'full-sync') return 'melodiq.ai_sync_active';
  if (kind === 'separate') return 'melodiq.vocal_separation_active';
  return isDownloading ? 'melodiq.downloading' : 'melodiq.processing';
}

/** Cover URL of a song, or null when it has none (`hasCover: false` hides stale covers). */
export function coverUrlOf(song: CoverSource): string | null {
  if (song.hasCover === false) return null;
  const raw = song.cover || song.coverThumbnail;
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/** File name of the song's txt without directory and extension. */
function safeNameOf(txtPath: string | undefined): string | undefined {
  return txtPath ? txtPath.split(/[/\\]/).pop()?.replace('.txt', '') : undefined;
}

/**
 * The unfinished job (pending or running) that belongs to the song, if any. An AI job wins over a
 * download into the song's folder, which can run or wait at the same time (#1299).
 */
export function findActiveJob<J extends JobLike>(
  song: JobMatchSong,
  jobs: readonly J[] | undefined,
): J | undefined {
  const safeName = safeNameOf(song.txtPath);
  const active = jobs?.filter(
    (j) =>
      j.status !== 'error' &&
      j.status !== 'done' &&
      ((song.id && j.songId === song.id) ||
        (song.jobId && j.jobId === song.jobId) ||
        (safeName && j.safeName === safeName) ||
        // a job carries the number as a string, a library song as a number
        (song.usdbId && String(j.usdbId) === String(song.usdbId))),
  );
  return active?.find((j) => aiJobKind(j.type) !== null) ?? active?.[0];
}

/** Whether a song offers a download button: not stored, no job running, has a USDB id and a handler. */
export function showsDownloadButton(state: {
  isDownloading?: boolean;
  isDownloaded?: boolean;
  hasActiveJob?: boolean;
  hasUsdbId: boolean;
  hasAction: boolean;
}): boolean {
  return (
    !state.isDownloading &&
    !state.isDownloaded &&
    !state.hasActiveJob &&
    state.hasUsdbId &&
    state.hasAction
  );
}

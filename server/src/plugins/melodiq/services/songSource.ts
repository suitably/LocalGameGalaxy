import type { SongSource } from '../../../core/types';

/** A well-formed source from `song.json` or a download; null when nothing usable is in it. */
export const readSource = (raw: unknown): SongSource | null => {
  if (!raw || typeof raw !== 'object') return null;
  const { usdbId, youtubeUrl } = raw as Record<string, unknown>;
  const source: SongSource = {
    ...(typeof usdbId === 'string' && /^\d{1,12}$/.test(usdbId) ? { usdbId } : {}),
    ...(typeof youtubeUrl === 'string' &&
    /^https?:\/\//i.test(youtubeUrl) &&
    youtubeUrl.length <= 500
      ? { youtubeUrl }
      : {}),
  };
  return source.usdbId || source.youtubeUrl ? source : null;
};

/** The `source` field of a `song.json` for spreading into its meta; empty when there is none. */
export const sourceField = (raw: unknown): { source?: SongSource } => {
  const source = readSource(raw);
  return source ? { source } : {};
};

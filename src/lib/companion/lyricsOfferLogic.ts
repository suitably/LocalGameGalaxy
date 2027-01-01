/** Pure helpers of "take their lyrics" on the library sharing screen. */
import type { LyricsOffer, PullRequest } from './libraryShareApi';

/** The songs that are AI-synced there and not here: what the one action for all takes. */
export const aiSyncedOnly = (offers: LyricsOffer[]): LyricsOffer[] =>
  offers.filter((o) => o.theirs.aiSync !== null && o.ours.aiSync === null);

export const lyricsRequest = ({ id }: Pick<LyricsOffer, 'id'>): PullRequest => ({
  kind: 'song',
  id,
  lyrics: true,
});

/** Date and time in the app's language; a dash when the other server sent none. */
export const changedText = (changedAt: number, language: string): string =>
  changedAt > 0
    ? new Date(changedAt).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })
    : '–';

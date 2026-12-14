import type { SongRequestOutcome } from './songRequestOutcome';

/** The i18n key of the phone's message for the host's answer to a song request. */
export function outcomeMessageKey(outcome: SongRequestOutcome): string {
  switch (outcome.status) {
    case 'started':
      return 'melodiq.playing_song';
    case 'queued':
      return 'melodiq.added_to_queue';
    case 'rejected':
      return outcome.reason === 'not_allowed'
        ? 'melodiq.guest_cannot_select'
        : 'melodiq.request_song_not_found';
  }
}

/** Neutral text while the host has not answered yet (`REQUEST_REPLY_TIMEOUT_MS`). */
export const REQUEST_SENT_KEY = 'melodiq.request_sent';

/** How long a phone waits for the host's answer before it shows the neutral text. */
export const REQUEST_REPLY_TIMEOUT_MS = 4000;

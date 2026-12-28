/**
 * A failed companion request in the app language; the server only writes English, so its text is
 * a detail behind the translated sentence [ID: LIB-COMPANION-ERROR-TEXT]
 */
import type { TFunction } from 'i18next';
import { CompanionRequestError } from './companionRequest';
import { PhoneHostDisconnectedError } from './phoneHostLink';

/** What `fetch` says in the browsers when no server answered, and our own time limits. */
const NO_ANSWER =
  /failed to fetch|networkerror|load failed|network request failed|api request timeout|webrtc connection timeout/i;

/** Whether `message` is that of a request the server did not answer (in time). */
export const isNoAnswer = (message: string): boolean => NO_ANSWER.test(message);

const kindOf = (status: number): 'denied' | 'not_found' | 'failed' | 'rejected' => {
  if (status === 401 || status === 403) return 'denied';
  if (status === 404) return 'not_found';
  return status >= 500 ? 'failed' : 'rejected';
};

/**
 * The line to show for `error`. Errors that do not come from a request keep their own message;
 * `fallback` (already translated) stands in for them when given.
 */
export function companionErrorText(t: TFunction, error: unknown, fallback?: string): string {
  if (error instanceof CompanionRequestError) {
    const text = t(`server.error.${kindOf(error.status)}`, { status: error.status });
    return error.reason ? `${text} (${error.reason})` : text;
  }
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof PhoneHostDisconnectedError || isNoAnswer(message)) {
    return t('server.error.offline');
  }
  return fallback ?? message;
}

import type { TFunction } from 'i18next';
import type { SeparationFailure } from '../logic/separationFailure';

/** User text for a failed vocal separation (#944): the out-of-memory hint, else the server error. */
export function separationFailureText(t: TFunction, failure: SeparationFailure): string {
  return failure.reason === 'out-of-memory'
    ? t('melodiq.separation_failed_oom')
    : t('melodiq.separation_failed', { error: failure.message });
}

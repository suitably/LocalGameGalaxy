/**
 * A failed GitHub call in the app language; GitHub only writes English, so its text is a detail
 * behind the translated sentence [ID: LIB-GITHUB-ERROR-TEXT]
 */
import type { TFunction } from 'i18next';
import type { GitHubFailure } from './github';

export function githubErrorText(t: TFunction, { code, error }: GitHubFailure): string {
  const text = t(`github.error.${code}`);
  // the reason of these two is all in the sentence
  return error && code !== 'offline' && code !== 'no_token' ? `${text} (${error})` : text;
}

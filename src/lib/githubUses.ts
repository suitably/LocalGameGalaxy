/**
 * What the app may use the stored GitHub key for [ID: LIB-GITHUB-USES]
 *
 * GitHub cannot limit a key to pull requests in somebody else's repository, so these switches
 * limit the app, not the key.
 */
import { storage, STORAGE_KEYS } from './storage';

export const GITHUB_USES = ['feedback', 'guessart', 'songs'] as const;
export type GitHubUse = (typeof GITHUB_USES)[number];

const KEYS: Record<GitHubUse, string> = {
  feedback: STORAGE_KEYS.GITHUB_USE_FEEDBACK,
  guessart: STORAGE_KEYS.GITHUB_USE_GUESSART,
  songs: STORAGE_KEYS.GITHUB_USE_SONGS,
};

/** Song corrections go to a repository of somebody else: off until the user allows them. */
export const isGitHubUseOn = (use: GitHubUse): boolean =>
  storage.get(KEYS[use], use === 'songs' ? 'false' : 'true') === 'true';

export const setGitHubUse = (use: GitHubUse, on: boolean): void => {
  storage.set(KEYS[use], String(on));
};

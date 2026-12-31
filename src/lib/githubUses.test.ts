import { beforeEach, expect, it } from 'vitest';
import { hasGitHubPAT, resolveGitHubConfig } from './github';
import { setGitHubUse } from './githubUses';
import { storage, STORAGE_KEYS } from './storage';

beforeEach(() => storage.clear());

it('keeps the key for the features it is allowed for', () => {
  storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'key');
  expect(hasGitHubPAT('feedback')).toBe(true);
  expect(hasGitHubPAT('songs')).toBe(false);
  expect(resolveGitHubConfig('songs').config).toBeNull();
  setGitHubUse('songs', true);
  setGitHubUse('feedback', false);
  expect(resolveGitHubConfig('songs').config?.token).toBe('key');
  expect(resolveGitHubConfig('feedback').config).toBeNull();
});

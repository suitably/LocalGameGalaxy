// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setHelperActive } from '../companion/companionSettings';
import { storage } from '../storage';
import { activeTrackerUrlsFromStorage } from './storedTrackers';
import { DEFAULT_PUBLIC_TRACKERS } from './trackerTypes';
import { useTrackerConfig } from './useTrackerConfig';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const [FIRST_PUBLIC, ...OTHER_PUBLIC] = DEFAULT_PUBLIC_TRACKERS;
const MINE = 'wss://mine.example';

const forget = () => {
  storage.remove('game_tracker_urls');
  storage.remove('game_tracker_preferences');
};
beforeEach(() => {
  forget();
  setHelperActive(false); // no companion server
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}')));
});
afterEach(() => {
  forget();
  setHelperActive(true);
  vi.unstubAllGlobals();
});

/** What the host uses with the same settings. */
function hostTrackers(): string[] {
  const seen = vi.fn<(urls: string[]) => void>();
  const Host = () => {
    seen(useTrackerConfig('game').activeTrackerUrls);
    return null;
  };
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Host />));
  act(() => root.unmount());
  return seen.mock.lastCall![0];
}

it.each([
  ['no settings', undefined, undefined, [...DEFAULT_PUBLIC_TRACKERS]],
  ['a custom tracker', [MINE], undefined, [...DEFAULT_PUBLIC_TRACKERS, MINE]],
  ['a public tracker switched off', [MINE], { [FIRST_PUBLIC]: false }, [...OTHER_PUBLIC, MINE]],
])('gives a guest the list the host uses with %s (#1520)', (_name, urls, preferences, expected) => {
  if (urls) storage.setJson('game_tracker_urls', urls);
  if (preferences) storage.setJson('game_tracker_preferences', preferences);
  expect(activeTrackerUrlsFromStorage('game')).toEqual(expected);
  expect(hostTrackers()).toEqual(expected);
});

it('ignores damaged settings', () => {
  storage.setJson('game_tracker_urls', [1, null]);
  storage.setJson('game_tracker_preferences', { [FIRST_PUBLIC]: 'no' });
  expect(activeTrackerUrlsFromStorage('game')).toEqual([...DEFAULT_PUBLIC_TRACKERS]);
});

it('puts the tracker of the companion server first and leaves the public ones off', () => {
  setHelperActive(true);
  storage.setJson('game_tracker_urls', [MINE]);
  const list = activeTrackerUrlsFromStorage('game');
  expect(list).toEqual(['ws://localhost:8000', MINE]);
  expect(hostTrackers()).toEqual(list);
});

// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';
import { setHelperActive } from '../../../lib/companion/companionSettings';
import { storage } from '../../../lib/storage';
import { DEFAULT_PUBLIC_TRACKERS } from '../../../lib/webrtc/trackerTypes';
import { resolveTrackerUrls } from './clientProfile';

afterEach(() => {
  storage.remove('melodiq_tracker_urls');
  setHelperActive(true);
});

it('takes the trackers of the link, else those of the settings with the public ones (#1520)', () => {
  setHelperActive(false); // no companion server
  storage.setJson('melodiq_tracker_urls', ['wss://mine.example']);
  expect(resolveTrackerUrls('?tracker=wss://a&tracker=wss://b')).toEqual(['wss://a', 'wss://b']);
  expect(resolveTrackerUrls('')).toEqual([...DEFAULT_PUBLIC_TRACKERS, 'wss://mine.example']);
});

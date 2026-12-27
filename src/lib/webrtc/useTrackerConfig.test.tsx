// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storage } from '../storage';
import { useTrackerConfig } from './useTrackerConfig';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => vi.unstubAllGlobals());

describe('useTrackerConfig', () => {
  it('a change on the settings page reaches the running host at once (#1268)', () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}')));
    storage.setJson('melodiq_tracker_urls', ['wss://mine.example']);
    const seen: Record<string, ReturnType<typeof useTrackerConfig>> = {};
    const Probe = ({ name }: { name: string }) => {
      const config = useTrackerConfig('melodiq');
      seen[name] = config;
      return null;
    };
    const root = createRoot(document.createElement('div'));
    act(() =>
      root.render(
        <>
          <Probe name="host" />
          <Probe name="settings" />
        </>,
      ),
    );
    expect(seen.host.activeTrackerUrls).toContain('wss://mine.example');

    act(() => seen.settings.addTrackerUrl('wss://new.example'));
    act(() => expect(seen.settings.addTrackerUrl('wss://new.example')).toBe('duplicate'));
    act(() => expect(seen.settings.addTrackerUrl('new.example:8000')).toBe('invalid'));
    expect(seen.host.activeTrackerUrls).toContain('wss://new.example');
    act(() => seen.settings.toggleTrackerActive('wss://mine.example', false));
    expect(seen.host.activeTrackerUrls).not.toContain('wss://mine.example');
    expect(seen.settings.activeTrackerUrls).toEqual(seen.host.activeTrackerUrls);
    expect(storage.getJson('melodiq_tracker_urls', [])).toEqual([
      'wss://mine.example',
      'wss://new.example',
    ]);

    act(() => seen.settings.restoreDefaultTrackers());
    expect(seen.host.trackerUrls).toEqual([]);
    act(() => root.unmount());
  });
});

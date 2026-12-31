// @vitest-environment happy-dom
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { YTPlayerOptions } from '../../../modules/youtube';
import { YouTubeBackgroundPlayer } from './YouTubeBackgroundPlayer';

const env = vi.hoisted(() => ({ options: null as YTPlayerOptions | null }));
vi.mock('../../../modules/youtube', () => ({
  ensureYouTubeIframeApi: async () => {},
  disableYouTubeCaptions: () => {},
  createYouTubePlayer: (_target: string, options: YTPlayerOptions) => {
    env.options = options;
    return { destroy: () => {} };
  },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

it("shows the video only while it runs: a paused one carries YouTube's own play button (#2505)", async () => {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () =>
    root.render(<YouTubeBackgroundPlayer videoId="abcdefghijk" videoRef={createRef()} />),
  );
  const opacity = () => getComputedStyle(host.firstElementChild!).opacity;
  const change = (data: number) =>
    act(() => env.options!.events.onStateChange!({ target: null as never, data }));

  expect(opacity()).toBe('0');
  change(1); // playing
  expect(opacity()).toBe('1');
  change(3); // buffering, e.g. after a seek
  expect(opacity()).toBe('1');
  change(2); // paused
  expect(opacity()).toBe('0');
  change(1);
  expect(opacity()).toBe('1');
  change(0); // ended: YouTube suggests other videos
  expect(opacity()).toBe('0');
});

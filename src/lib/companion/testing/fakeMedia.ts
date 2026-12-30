/** An element as a silent server leaves it: happy-dom loads and plays nothing by itself (#2307). */
import { vi } from 'vitest';

/**
 * Every media element behaves like a browser's from here on (until `vi.restoreAllMocks()`): `play()`
 * stays unanswered until the element has data or is stopped. `state(el).readyState` is what arrived.
 */
export function fakeMedia() {
  interface State {
    paused: boolean;
    readyState: number;
    answers: { resolve: () => void; reject: (e: unknown) => void }[];
  }
  const states = new WeakMap<HTMLMediaElement, State>();
  const state = (el: HTMLMediaElement): State => {
    if (!states.has(el)) states.set(el, { paused: true, readyState: 0, answers: [] });
    return states.get(el)!;
  };
  const settle = (el: HTMLMediaElement, error?: string) => {
    for (const { resolve, reject } of state(el).answers.splice(0))
      if (error) reject(new DOMException('play() ended', error));
      else resolve();
  };
  const stopped = (el: HTMLMediaElement, type: string) => {
    if (!state(el).paused) {
      state(el).paused = true;
      settle(el, 'AbortError');
    }
    el.dispatchEvent(new Event(type));
  };
  const media = HTMLMediaElement.prototype;
  vi.spyOn(media, 'paused', 'get').mockImplementation(function (this: HTMLMediaElement) {
    return state(this).paused;
  });
  vi.spyOn(media, 'readyState', 'get').mockImplementation(function (this: HTMLMediaElement) {
    return state(this).readyState;
  });
  vi.spyOn(media, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    stopped(this, 'pause');
  });
  const load = vi.spyOn(media, 'load').mockImplementation(function (this: HTMLMediaElement) {
    state(this).readyState = 0;
    this.currentTime = 0;
    stopped(this, 'emptied');
    this.dispatchEvent(new Event('loadstart'));
  });
  const play = vi.spyOn(media, 'play').mockImplementation(function (this: HTMLMediaElement) {
    const starts = state(this).paused;
    state(this).paused = false;
    if (starts) this.dispatchEvent(new Event('play'));
    if (state(this).readyState >= 3) return Promise.resolve();
    return new Promise<void>((resolve, reject) => state(this).answers.push({ resolve, reject }));
  });
  /** Data arrives: enough to play (4), or a piece that is not (below 3). */
  const receive = (el: HTMLMediaElement, readyState: number) => {
    state(el).readyState = readyState;
    el.dispatchEvent(new Event('progress'));
    if (readyState < 3) return;
    settle(el);
    if (!state(el).paused) el.dispatchEvent(new Event('playing'));
  };
  /** Everything that arrived was played. */
  const runDry = (el: HTMLMediaElement) => {
    state(el).readyState = 2;
    el.dispatchEvent(new Event('waiting'));
  };
  /** The source cannot be loaded. */
  const refuse = (el: HTMLMediaElement) => {
    el.dispatchEvent(new Event('error'));
    settle(el, 'NotSupportedError');
  };
  return { load, play, receive, runDry, refuse };
}

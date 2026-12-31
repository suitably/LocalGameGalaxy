// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from './companionRequest';
import { watchMediaSilence } from './mediaSilence';
import { fakeMedia } from './testing/fakeMedia';

let media: ReturnType<typeof fakeMedia>;
let el: HTMLAudioElement;
const onSilent = vi.fn();
const pass = (part: number) => vi.advanceTimersByTime(SILENCE_LIMIT_MS * part);

beforeEach(() => {
  vi.useFakeTimers();
  media = fakeMedia();
  el = document.createElement('audio');
  onSilent.mockClear();
  watchMediaSilence(el, onSilent);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const play = () => void el.play().catch(() => {});

it('counts from play() on, not while nobody wants to hear it', () => {
  pass(3);
  play();
  pass(0.99);
  expect(onSilent).not.toHaveBeenCalled();
  pass(0.01);
  expect(onSilent).toHaveBeenCalledTimes(1);
});

it('lets a slow server take as long as it needs', () => {
  play();
  for (let i = 0; i < 5; i++) {
    pass(0.75);
    media.receive(el, 1);
  }
  media.receive(el, 4);
  pass(3);
  expect(onSilent).not.toHaveBeenCalled();
});

it('counts when the data ends in the middle, also while the position is moved', () => {
  play();
  media.receive(el, 4);
  pass(2);
  media.runDry(el);
  for (let i = 0; i < 9; i++) {
    pass(0.1);
    el.dispatchEvent(new Event('seeking'));
  }
  expect(onSilent).not.toHaveBeenCalled();
  pass(0.1);
  expect(onSilent).toHaveBeenCalledTimes(1);
});

it('does not count a paused element', () => {
  play();
  pass(0.75);
  el.pause();
  pass(3);
  play();
  pass(0.75);
  expect(onSilent).not.toHaveBeenCalled();
});

it('stops when the watch ends', () => {
  const other = document.createElement('audio');
  const end = watchMediaSilence(other, onSilent);
  void other.play().catch(() => {});
  end();
  pass(2);
  other.dispatchEvent(new Event('waiting'));
  pass(2);
  expect(onSilent).not.toHaveBeenCalled();
});

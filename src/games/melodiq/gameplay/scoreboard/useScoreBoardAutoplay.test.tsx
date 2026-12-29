// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useScoreBoardAutoplay } from './useScoreBoardAutoplay';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('counts down once and then shows no countdown, also when the results stay (#2257)', () => {
  vi.useFakeTimers();
  const onExit = vi.fn();
  let countdown: number | null = null;
  function Board() {
    const autoplay = useScoreBoardAutoplay({ playerCount: 0, noPlayersDelay: 3, onExit });
    useEffect(() => {
      countdown = autoplay.countdown;
    });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Board />));
  expect(countdown).toBe(3);
  act(() => vi.advanceTimersByTime(2000));
  expect(countdown).toBe(1);
  act(() => vi.advanceTimersByTime(1000));
  expect(countdown).toBeNull();
  act(() => vi.advanceTimersByTime(60_000));
  expect(onExit).toHaveBeenCalledExactlyOnceWith(false);
  act(() => root.unmount());
  vi.useRealTimers();
});

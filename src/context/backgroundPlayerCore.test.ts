import { describe, expect, it, vi } from 'vitest';
import {
  backgroundPlayerEntry,
  nextBackgroundPlayer,
  type BackgroundPlayer,
  type BackgroundPlayerControls,
} from './backgroundPlayerCore';

const info = { source: 'Game', title: 'Song', subtitle: 'Artist', isPlaying: true, path: '/g?r=1' };

const entry = (id: string): BackgroundPlayer =>
  backgroundPlayerEntry(id, info, { current: { onTogglePlay: () => {} } }, false);

describe('nextBackgroundPlayer', () => {
  it('sets and replaces the entry', () => {
    const a = entry('a');
    const b = entry('b');
    expect(nextBackgroundPlayer(null, 'a', a)).toBe(a);
    expect(nextBackgroundPlayer(a, 'b', b)).toBe(b);
  });

  it('removes only the entry of the game that asks', () => {
    const a = entry('a');
    expect(nextBackgroundPlayer(a, 'a', null)).toBeNull();
    expect(nextBackgroundPlayer(a, 'b', null)).toBe(a);
    expect(nextBackgroundPlayer(null, 'a', null)).toBeNull();
  });
});

describe('backgroundPlayerEntry', () => {
  it('carries the info under the game id', () => {
    expect(entry('game')).toMatchObject({ ...info, id: 'game' });
  });

  it('has no next without a handler', () => {
    expect(entry('game').onNext).toBeUndefined();
  });

  it('calls the controls that are current when used, not those of its creation', () => {
    const first = { onTogglePlay: vi.fn(), onNext: vi.fn() };
    const second = { onTogglePlay: vi.fn(), onNext: vi.fn() };
    const controls: { current: BackgroundPlayerControls } = { current: first };
    const player = backgroundPlayerEntry('game', info, controls, true);
    controls.current = second;

    player.onTogglePlay();
    player.onNext?.();
    expect(first.onTogglePlay).not.toHaveBeenCalled();
    expect(first.onNext).not.toHaveBeenCalled();
    expect(second.onTogglePlay).toHaveBeenCalledTimes(1);
    expect(second.onNext).toHaveBeenCalledTimes(1);
  });
});

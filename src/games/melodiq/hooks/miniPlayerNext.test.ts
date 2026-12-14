import { describe, expect, it, vi } from 'vitest';
import type { SongMeta } from '../db';
import { advanceQueue, decideQueueAdvance, type AdvanceArgs } from './miniPlayerNext';
import { IDLE_PLAYBACK_STATE } from './usePlaybackReporting';
import type { QueueItem } from './useQueue';

const item = (isDownloading = false): QueueItem =>
  ({
    id: 'q',
    song: { id: 's', title: 'T', isDownloading } as SongMeta,
    participants: [],
  }) as never;

function args(queue: QueueItem[], over: Partial<AdvanceArgs> = {}) {
  const a = {
    queue,
    popNext: vi.fn(() => queue.shift() ?? null),
    onSelectSong: vi.fn(),
    setNowPlaying: vi.fn(),
    setRemoteSong: vi.fn(),
    setPlaybackState: vi.fn(),
    sendRemoteCommand: vi.fn(),
    setFeedbackMessage: vi.fn(),
    waitingForDownloadText: 'Waiting',
    onExitSession: vi.fn(),
    isTVConnected: true,
    ...over,
  };
  return a;
}

describe('decideQueueAdvance', () => {
  it('stops on skipQueue, waits for a downloading head, else tries the next entry', () => {
    expect(decideQueueAdvance([item()], { skipQueue: true })).toBe('stop');
    expect(decideQueueAdvance([item(true)], { waitForDownload: true })).toBe('wait');
    expect(decideQueueAdvance([item(true)])).toBe('play');
    expect(decideQueueAdvance([], { waitForDownload: true })).toBe('play');
  });
});

describe('advanceQueue', () => {
  it('plays the next entry', () => {
    const a = args([item()]);
    expect(advanceQueue(a)).toBe('play');
    expect(a.onSelectSong).toHaveBeenCalledOnce();
    expect(a.setNowPlaying).not.toHaveBeenCalled();
  });

  it('waits for a download without popping', () => {
    const a = args([item(true)]);
    expect(advanceQueue(a, { waitForDownload: true })).toBe('wait');
    expect(a.popNext).not.toHaveBeenCalled();
    expect(a.setFeedbackMessage).toHaveBeenCalledWith('Waiting');
  });

  it('resets everything on an empty queue and stops the TV when asked', () => {
    const a = args([]);
    expect(advanceQueue(a, { stopTv: true })).toBe('stop');
    expect(a.setNowPlaying).toHaveBeenCalledWith(null);
    expect(a.setRemoteSong).toHaveBeenCalledWith(null);
    expect(a.setPlaybackState).toHaveBeenCalledWith(IDLE_PLAYBACK_STATE);
    expect(a.sendRemoteCommand).toHaveBeenCalledWith({ command: 'NEXT' });
    expect(a.onExitSession).toHaveBeenCalled();
  });

  it('clears the ended TV song before starting the next entry', () => {
    const order: string[] = [];
    const a = args([item()], {
      setRemoteSong: vi.fn(() => void order.push('clear')),
      onSelectSong: vi.fn(() => void order.push('select')),
    });
    expect(advanceQueue(a, { clearRemoteSong: true })).toBe('play');
    expect(order).toEqual(['clear', 'select']);
    const b = args([item()]);
    advanceQueue(b);
    expect(b.setRemoteSong).not.toHaveBeenCalled();
  });

  it('leaves the TV alone when its song already ended, and skips the reset when asked', () => {
    const a = args([]);
    advanceQueue(a);
    expect(a.sendRemoteCommand).not.toHaveBeenCalled();
    const b = args([]);
    advanceQueue(b, { resetOnEmpty: false });
    expect(b.setNowPlaying).not.toHaveBeenCalled();
  });
});

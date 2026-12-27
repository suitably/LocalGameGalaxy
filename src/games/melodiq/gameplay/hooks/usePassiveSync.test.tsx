// @vitest-environment happy-dom
import { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PassiveGameState } from '../../types';
import { PASSIVE_PLAY_RETRY_MS } from '../logic/passivePlayback';
import type { SessionRole } from '../logic/sessionRole';
import { TV_GAME_STATE_EVENT } from '../logic/windowEvents';
import type { PlayerRuntime } from './PlayerRuntime';
import { usePassiveSync } from './usePassiveSync';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** An `<audio>` whose `play()` fails with `failure.name` until that is cleared. */
function fakeAudio(errorName: string | null) {
  const failure = { name: errorName };
  const audio = {
    paused: true,
    ended: false,
    seeking: false,
    currentTime: 0,
    playbackRate: 1,
    play: vi.fn(async () => {
      if (failure.name) throw new DOMException('play() failed', failure.name);
      audio.paused = false;
    }),
    pause: vi.fn(() => {
      audio.paused = true;
    }),
  };
  return { audio, failure };
}

function mountScreen(role: SessionRole, audio: ReturnType<typeof fakeAudio>['audio']) {
  const seen = { blocked: false };
  function Screen() {
    const [blocked, setPassivePlayBlocked] = useState(false);
    const [players, setPlayers] = useState<PlayerRuntime[]>([]);
    seen.blocked = blocked;
    usePassiveSync({
      role,
      passiveState: null,
      players,
      setPlayers,
      playersRef: useRef<PlayerRuntime[]>([]),
      scoreDisplayRef: useRef(null),
      audioRef: useRef(audio as unknown as HTMLAudioElement),
      isPlayingRef: useRef(false),
      setIsPlaying: vi.fn(),
      setIsFinished: vi.fn(),
      setIsPausedForScore: vi.fn(),
      setPassivePlayBlocked,
      reloadFailedAudio: () => {},
      virtualTimeRef: useRef(0),
    });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Screen />));
  return { seen, unmount: () => act(() => root.unmount()) };
}

const TV: SessionRole = { kind: 'mirror', tvLayout: true };

const hostSends = (isPlaying: boolean) =>
  act(async () => {
    const detail: PassiveGameState = {
      players: [],
      isPlaying,
      isFinished: false,
      isPausedForScore: false,
      currentTime: 10,
    };
    window.dispatchEvent(new CustomEvent(TV_GAME_STATE_EVENT, { detail }));
  });

describe('usePassiveSync: audio the browser blocks (#1465)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('asks for a tap when the autoplay policy blocks the TV, until a retry plays', async () => {
    const { audio, failure } = fakeAudio('NotAllowedError');
    const { seen, unmount } = mountScreen(TV, audio);
    await hostSends(true);
    expect(seen.blocked).toBe(true);

    failure.name = null;
    vi.advanceTimersByTime(PASSIVE_PLAY_RETRY_MS);
    await hostSends(true);
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(seen.blocked).toBe(false);
    unmount();
  });

  it('stops asking while the host is paused: a tap would start the song on the TV alone', async () => {
    const { audio } = fakeAudio('NotAllowedError');
    const { seen, unmount } = mountScreen(TV, audio);
    await hostSends(true);
    await hostSends(false);
    expect(seen.blocked).toBe(false);

    await hostSends(true);
    expect(seen.blocked).toBe(true);
    unmount();
  });

  it('does not ask when play() failed for another reason', async () => {
    const { audio } = fakeAudio('AbortError');
    const { seen, unmount } = mountScreen(TV, audio);
    await hostSends(true);
    expect(audio.play).toHaveBeenCalled();
    expect(seen.blocked).toBe(false);
    unmount();
  });

  it('never asks on a phone, which plays no audio', async () => {
    const { audio } = fakeAudio('NotAllowedError');
    const { seen, unmount } = mountScreen({ kind: 'client' }, audio);
    await hostSends(true);
    expect(seen.blocked).toBe(false);
    unmount();
  });
});

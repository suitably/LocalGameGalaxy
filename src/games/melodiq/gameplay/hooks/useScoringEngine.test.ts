// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from '../../logic/songVocals';
import type { SongWithNotes } from '../PitchVisualizer';
import { TRACK_MAX_POINTS } from '../logic/noteScoring';
import { deriveSessionRole } from '../logic/sessionRole';
import { PlayerRuntime } from './PlayerRuntime';
import { useScoringEngine } from './useScoringEngine';

vi.mock('../../../../lib/utils/steadyTicker', () => ({ startSteadyTicker: () => () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const TICK_MS = 20;

// Ten notes of eight beats (120 BPM on UltraStar's quarter grid: 1 s each) without gaps: 10 s of singing, 100 points per note
const songAt = (pitch: number) => {
  // every other note a third higher, so the note before or after is a miss
  const notes: Note[] = Array.from({ length: 10 }, (_, i) => ({
    type: ':',
    start: i * 8,
    duration: 8,
    pitch: pitch + (i % 2) * 4,
    text: 'la',
  }));
  return {
    bpm: 120,
    gap: 0,
    notes,
    tracks: [{ name: 'P1', notes }],
  } as unknown as SongWithNotes;
};

let now = 0;
let frame: FrameRequestCallback | null = null;
let root: Root;

beforeEach(() => {
  now = 0;
  frame = null;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frame = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A running host session with one bot, which sings every note perfectly. */
function startSession({ pitch = 60, micLatency = 0 } = {}) {
  const audio = { currentTime: 0, duration: 10, paused: false };
  const player = new PlayerRuntime({ id: 'bot', name: 'Bot', hue: 0, deviceId: 'BOT' });
  const triggerHit = vi.fn();
  const ref = <T>(current: T) => ({ current });
  const props = {
    players: [player],
    audioRef: ref(audio as unknown as HTMLAudioElement),
    vocalsRef: ref(null),
    videoRef: ref(null),
    scoreDisplayRef: ref({ triggerHit }),
    progressLineRef: ref(null),
    isPlayingRef: ref(true),
    parsedSong: songAt(pitch),
    micLatency,
    goldenNoteMultiplier: 2,
    devPitchOverride: null,
    role: deriveSessionRole({}),
    _duration: 10,
    virtualTimeRef: ref(0),
  };
  // A component without JSX: it only runs the hook
  const Probe = () => {
    useScoringEngine(props);
    return null;
  };
  root = createRoot(document.createElement('div'));
  act(() => root.render(createElement(Probe)));

  const tick = () => {
    now += TICK_MS;
    frame?.(now);
  };
  return {
    audio,
    player,
    triggerHit,
    tick,
    /** Plays from the current position up to `untilSec`. */
    playTo(untilSec: number) {
      while (audio.currentTime < untilSec - 1e-6) {
        audio.currentTime += TICK_MS / 1000;
        tick();
      }
    },
  };
}

describe('useScoringEngine', () => {
  it('gives a perfectly sung track its maximum', () => {
    const s = startSession();
    s.playTo(10);
    expect(s.player.score).toBeGreaterThan(TRACK_MAX_POINTS * 0.98);
    expect(s.player.score).toBeLessThanOrEqual(TRACK_MAX_POINTS);
  });

  it('gives the bot its maximum on notes at and below C4 (#1500)', () => {
    const s = startSession({ pitch: -7 });
    s.playTo(10);
    expect(s.player.score).toBeGreaterThan(TRACK_MAX_POINTS * 0.98);
    expect(s.player.combo).toBe(10);
  });

  it('gives the bot its maximum with a microphone latency on the host (#1501)', () => {
    const s = startSession({ micLatency: 200 });
    s.playTo(10);
    expect(s.player.score).toBeGreaterThan(TRACK_MAX_POINTS * 0.98);
    expect(s.player.combo).toBe(10);
  });

  it('never exceeds the track maximum when a passage is rewound and sung again', () => {
    const s = startSession();
    s.playTo(5);
    s.audio.currentTime = 0;
    s.playTo(8);
    s.audio.currentTime = 2.5;
    s.playTo(10);
    expect(s.player.trackScores[0]).toBeGreaterThan(TRACK_MAX_POINTS * 0.98);
    expect(s.player.trackScores[0]).toBeLessThanOrEqual(TRACK_MAX_POINTS);
  });

  it('takes back points, segments and combo of the rewound notes at once', () => {
    const s = startSession();
    s.playTo(6);
    s.audio.currentTime = 2;
    s.tick();
    // Notes 0 and 1 stay; the bot already sings note 2 again
    expect(s.player.score).toBeGreaterThan(190);
    expect(s.player.score).toBeLessThan(210);
    expect(Object.keys(s.player.segmentsRef.current)).toEqual(['0', '1', '2']);
    expect(s.player.combo).toBe(1);
  });

  it('starts from nothing after a restart and shows it on the score display', () => {
    const s = startSession();
    s.playTo(6);
    s.player.config.deviceId = 'silent'; // nobody sings any more
    s.audio.currentTime = 0;
    s.tick();
    expect(s.player.score).toBe(0);
    expect(s.player.segmentsRef.current).toEqual({});
    expect(s.triggerHit).toHaveBeenLastCalledWith('bot', 'Miss', 0, 0);
    expect(s.player.lastHit).toMatchObject({ rating: 'Miss', score: 0 });
  });

  it('keeps the score while the audio source is switched (position 0, not playing)', () => {
    const s = startSession();
    s.playTo(6);
    const before = s.player.score;
    s.audio.paused = true;
    s.audio.currentTime = 0;
    s.tick();
    s.audio.currentTime = 6;
    s.audio.paused = false;
    s.tick();
    expect(s.player.score).toBeGreaterThanOrEqual(before);
    expect(s.player.score).toBeLessThan(before + 10);
  });
});

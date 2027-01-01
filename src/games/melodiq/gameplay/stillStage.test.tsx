// @vitest-environment happy-dom
import { act } from 'react';
import { ThemeProvider } from '@mui/material';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from '../../../lib/testing/stubCanvas';
import appTheme from '../../../lib/theme';
import type { PitchResult } from '../audio/MicrophoneManager';
import { applySungSegments } from '../logic/hostStateStream';
import { LyricsDisplay } from './LyricsDisplay';
import { PitchVisualizer, type SongWithNotes, type SungSegment } from './PitchVisualizer';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** 125 ms per beat; one long note from the start. */
const song: SongWithNotes = {
  id: 's',
  title: 'T',
  artist: 'A',
  bpm: 120,
  gap: 0,
  notes: [{ type: ':', start: 0, duration: 40, pitch: 60, text: 'la' }],
};

let root: Root;
let host: HTMLElement;
let canvas: ReturnType<typeof stubCanvas>;
let time = 1;
let reads = 0;
const audio = {
  get currentTime() {
    reads++;
    return time;
  },
  paused: true,
  ended: false,
};
const audioRef = { current: audio as unknown as HTMLAudioElement };
const pitchRef = { current: null as PitchResult | null };
let segmentsRef: { current: Record<number, SungSegment[]> };

beforeEach(() => {
  time = 1;
  audio.paused = true;
  segmentsRef = { current: {} };
  canvas = stubCanvas();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const showLane = (hidden = false) =>
  act(() =>
    root.render(
      <ThemeProvider theme={appTheme}>
        <PitchVisualizer
          song={song}
          audioRef={audioRef}
          currentPitchRef={pitchRef}
          sungSegmentsRef={segmentsRef}
          hidden={hidden}
        />
      </ThemeProvider>,
    ),
  );
/** How many of the next `n` frames drew a new picture. */
const pictures = (n: number) => canvas.frames(n).filter((c) => c === 'clearRect').length;

describe('PitchVisualizer', () => {
  it('draws a paused song once, and again after a seek and from the start on', () => {
    showLane();
    expect(pictures(60)).toBe(1);
    time = 2;
    expect(pictures(60)).toBe(1);
    audio.paused = false;
    expect(pictures(60)).toBe(60);
    audio.paused = true;
    expect(pictures(60)).toBe(1);
  });

  it('shows what was sung when it arrives during a pause (a TV that joins)', () => {
    showLane();
    pictures(2);
    const sung = (endBeat: number) => ({
      0: [{ noteIndex: 0, startBeat: 0, endBeat, trackIndex: 0 }],
    });
    segmentsRef.current = applySungSegments(segmentsRef.current, sung(4), false);
    expect(pictures(60)).toBe(1);
    segmentsRef.current = applySungSegments(segmentsRef.current, sung(6), true);
    expect(pictures(60)).toBe(1);
    segmentsRef.current = applySungSegments(segmentsRef.current, {}, true);
    expect(pictures(60)).toBe(0);
  });

  it('lets the sparks end in a pause on a note that is sung right', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    segmentsRef.current = { 0: [{ noteIndex: 0, startBeat: 0, endBeat: 39, trackIndex: 0 }] };
    audio.paused = false;
    showLane();
    expect(canvas.frames(5)).toContain('arc');
    audio.paused = true;
    expect(pictures(60)).toBeLessThan(30);
    expect(pictures(60)).toBe(0);
  });

  it('draws nothing while the session is hidden, also when the song plays', () => {
    audio.paused = false;
    showLane(true);
    expect(pictures(60)).toBe(0);
    expect(canvas.waiting()).toBe(false);
    showLane(false);
    expect(pictures(60)).toBe(60);
    showLane(true);
    expect(pictures(60)).toBe(0);
  });

  it('draws at most two canvas pixels per CSS pixel', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
    showLane();
    const el = host.querySelector('canvas')!;
    expect([el.width, el.height]).toEqual([600, 200]);
  });
});

describe('LyricsDisplay', () => {
  const showLyrics = (hidden: boolean) =>
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <LyricsDisplay song={song} audioRef={audioRef} hidden={hidden} />
        </ThemeProvider>,
      ),
    );

  it('does not follow the song while the session is hidden', () => {
    audio.paused = false;
    showLyrics(true);
    reads = 0;
    act(() => void canvas.frames(10));
    expect(reads).toBe(0);
    showLyrics(false);
    act(() => void canvas.frames(10));
    expect(reads).toBeGreaterThan(0);
  });
});

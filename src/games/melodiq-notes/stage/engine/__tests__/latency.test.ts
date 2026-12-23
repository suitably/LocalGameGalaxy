import { describe, expect, it } from 'vitest';
import type { InstrumentKind, ScoreSong } from '../../../../../modules/music-score';
import { accuracy } from '../../logic/judging';
import { nothingLeftToPlay } from '../transport';
import { StageEngine } from '../StageEngine';
import type { StageMode } from '../types';
import { fakeSound, song } from './fixtures';

const STEP = 0.01;
const LATENCIES = [0, 100, 200, 300, 500];

/** `song()` with a drum hit on every beat and other notes for the piano, when given. */
function scoreOf(piano?: { t: number; dur: number; pitch: number }[]): ScoreSong {
  const s = song();
  const drums = Array.from({ length: 16 }, (_, t) => ({ t, dur: 0.25, pitch: 36 }));
  s.parts = s.parts.map((p) =>
    p.id === 'drums'
      ? { ...p, notes: drums }
      : p.id === 'piano' && piano
        ? { ...p, notes: piano }
        : p,
  );
  return s;
}

function stage(
  latencyMs: number,
  {
    mode = 'perform' as StageMode,
    partId = 'piano',
    inst = 'keyboard' as InstrumentKind,
    piano = undefined as Parameters<typeof scoreOf>[0],
  } = {},
) {
  const e = new StageEngine(fakeSound());
  e.loadSong(scoreOf(piano), [{ partId, inst }]);
  e.configureInput({ inputLatencyMs: latencyMs });
  e.setMode(mode);
  return e;
}

/** The beat the player hears and plays to; what they do reaches the engine at `e.beat`. */
const playedBeat = (e: StageEngine) =>
  e.beat - e.inputLatencyMs / 1000 / e.secPerBeat(Math.max(0, e.beat));

/** Plays every note `lateSec` after the beat it is heard on, until the song ends. */
function playAll(e: StageEngine, lateSec = 0) {
  const p = e.players[0];
  let next = 0;
  e.start();
  for (let i = 0; i < 5000 && e.state === 'playing'; i++) {
    e.tick(STEP);
    while (
      next < p.notes.length &&
      playedBeat(e) >= p.notes[next].t + lateSec / e.secPerBeat(p.notes[next].t)
    )
      e.hit(p.notes[next++].lane);
  }
  expect(e.state).toBe('done');
  return p.notes.map((n) => n.judged);
}

const all = (kind: string) => Array(16).fill(kind);

describe('calibrated input latency', () => {
  const parts = [
    ['keys', 'piano', 'keyboard'],
    ['drums', 'drums', 'drums'],
    ['strings', 'piano', 'guitar'],
  ] as const;
  for (const [view, partId, inst] of parts)
    it.each(LATENCIES)(`${view}: playing on time is perfect at %i ms`, (ms) => {
      const e = stage(ms, { partId, inst });
      expect(e.players[0].instrument.view).toBe(view);
      expect(playAll(e)).toEqual(all('perfect'));
    });

  it.each(LATENCIES)('practice: playing on time is perfect at %i ms', (ms) => {
    expect(playAll(stage(ms, { mode: 'practice' }))).toEqual(all('perfect'));
  });

  it.each(LATENCIES)('a hit late but within the window counts at %i ms', (ms) => {
    expect(playAll(stage(ms), 0.12)).toEqual(all('good'));
  });

  it.each(LATENCIES)('notes nobody plays are still misses at %i ms', (ms) => {
    const e = stage(ms);
    e.start();
    for (let i = 0; i < 2000; i++) e.tick(STEP);
    expect(e.state).toBe('done');
    expect(e.players[0].notes.map((n) => n.judged)).toEqual(all('miss'));
  });

  it.each(LATENCIES)('pitch view: a melody sung on time is perfect at %i ms', (ms) => {
    const e = stage(ms, { inst: 'vocals' });
    const p = e.players[0];
    expect(p.instrument.view).toBe('pitch');
    e.start();
    for (let i = 0; i < 2000 && e.state === 'playing'; i++) {
      const n = p.notes.find((x) => playedBeat(e) >= x.t && playedBeat(e) < x.t + x.dur);
      e.setVoice(n?.pitch ?? 0, !!n);
      e.tick(STEP);
    }
    expect(e.state).toBe('done');
    expect(p.notes.map((n) => n.judged)).toEqual(all('perfect'));
  });

  it.each(LATENCIES)('pitch view: a last note rounded past the song end counts at %i ms', (ms) => {
    const e = stage(ms, { inst: 'vocals', piano: [{ t: 12, dur: 4.008, pitch: 60 }] });
    e.setSpeed(1.5); // 180 bpm: 500 ms are more than the beat the song runs on
    e.setVoice(60, true);
    e.start();
    for (let i = 0; i < 2000 && e.state === 'playing'; i++) e.tick(STEP);
    expect(e.state).toBe('done');
    expect(e.players[0].notes.map((n) => n.judged)).toEqual(['perfect']);
  });

  it('the rest cannot be skipped before the last note is judged', () => {
    const e = stage(300, { piano: [{ t: 0, dur: 0.25, pitch: 60 }] });
    e.start();
    for (let i = 0; i < 220; i++) e.tick(STEP); // beat 0.4: the note ended, its sound not yet heard
    expect(nothingLeftToPlay(e)).toBe(false);
    for (let i = 0; i < 40; i++) e.tick(STEP);
    expect(nothingLeftToPlay(e)).toBe(true);
  });
});

describe('end of a loop pass', () => {
  const bar = [0, 1, 2, 3, 3.75, 4, 5].map((t) => ({ t, dur: 0.25, pitch: 60 }));

  /** Loops bar 1 at full speed, plays the beats in `played`; the accuracy and length of pass one. */
  function firstPass(latencyMs: number, played: number[]) {
    const e = stage(latencyMs, { mode: 'practice', piano: bar });
    e.setSpeed(1);
    e.setLoop(0);
    let pass: { accuracy: number; judged: number } | null = null;
    e.configureInput({
      onLoopPass: () => {
        const { stats } = e.players[0];
        pass ??= { accuracy: accuracy(stats), judged: stats.judged };
      },
    });
    const left = [...played];
    e.start();
    let ticks = 0;
    for (; ticks < 2000 && !pass; ticks++) {
      e.tick(STEP);
      while (!pass && left.length && playedBeat(e) >= left[0]) {
        left.shift();
        e.hit(60);
      }
    }
    return { e, pass, sec: ticks * STEP };
  }

  it.each(LATENCIES)('counts a last note nobody played at %i ms', (ms) => {
    expect(firstPass(ms, [0, 1, 2, 3]).pass).toEqual({ accuracy: 0.8, judged: 5 });
  });

  it.each(LATENCIES)('takes a last note played on time at %i ms', (ms) => {
    expect(firstPass(ms, [0, 1, 2, 3, 3.75]).pass).toEqual({ accuracy: 1, judged: 5 });
  });

  it('does not count notes behind the loop while it waits for the last one', () => {
    const { pass } = firstPass(500, [0, 1, 2, 3, 4]);
    expect(pass).toEqual({ accuracy: 0.8, judged: 5 });
  });

  it.each(LATENCIES)('keeps the pulse and more than a beat of lead-in at %i ms', (ms) => {
    const { e, sec } = firstPass(ms, [0, 1, 2, 3]);
    // the lead-in starts at beat -2 and two beats are a second: whole beats since the start
    const beats = sec / 0.5 - 2;
    expect((((beats - e.beat) % 1) + 1.5) % 1).toBeCloseTo(0.5, 5);
    expect(e.beat).toBeGreaterThanOrEqual(-2);
    expect(e.beat).toBeLessThan(-1);
  });
});

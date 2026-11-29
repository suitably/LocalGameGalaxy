import { describe, it, expect } from 'vitest';
import { StageEngine } from '../StageEngine';
import { heardBeat, practiseBars, stopPractising } from '../transport';
import { fakeSound, run, song } from './fixtures';

describe('practiseBars', () => {
  it('practising a bar from the results of a performance jumps there at 75 % in practice mode', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    e.setMode('perform');
    e.start();
    run(e, 12);
    expect(e.state).toBe('done');
    practiseBars(e, 1, 2, 0.75);
    e.start();
    expect(e.mode).toBe('practice');
    expect(e.speed).toBe(0.75);
    expect(e.loop).toEqual({ from: 4, to: 12 });
    expect(e.state).toBe('playing');
    expect(e.beat).toBeGreaterThanOrEqual(0);
    expect(e.beat).toBeLessThan(4);
  });
});

describe('back button while looping', () => {
  it('jumps back to the loop start instead of the first note while looping', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    e.setLoop(2, 3);
    e.start();
    run(e, 2);
    e.seekTo(14);
    e.jumpToFirstNote(3);
    expect(e.loop).toEqual({ from: 8, to: 16 });
    expect(e.beat).toBeLessThan(8);
    expect(e.beat).toBeGreaterThanOrEqual(8 - e.countIn);
    e.setLoop(null);
    e.jumpToFirstNote(3);
    expect(e.beat).toBe(-e.countIn);
  });
});

describe('loop pass hook (#638)', () => {
  it('reports every loop pass and lets the listener pause before it starts over', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    const seen: number[] = [];
    e.onLoopPass = (engine) => {
      seen.push(engine.beat);
      if (seen.length === 2) engine.pause();
    };
    e.setLoop(1, 2);
    e.start();
    run(e, 30);
    expect(seen).toHaveLength(2);
    expect(seen.every((b) => b >= 12)).toBe(true);
    expect(e.state).toBe('paused');
  });

  it('starts the totals over with every loop pass, so they show that pass', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    e.setLoop(1, 2);
    const judged: number[] = [];
    e.onLoopPass = (engine) => {
      judged.push(engine.focus!.stats.judged);
    };
    e.start();
    run(e, 30);
    expect(judged.length).toBeGreaterThanOrEqual(2);
    expect(judged[0]).toBeGreaterThan(0);
    expect(new Set(judged).size).toBe(1);
  });
});

describe('stopPractising (#664)', () => {
  it('ends the guided-practice loop and lets the song play on', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    practiseBars(e, 1, 1, 0.75);
    e.start();
    run(e, 1);
    stopPractising(e);
    expect(e.loop).toBeNull();
    expect(e.state).toBe('playing');
    run(e, 10);
    expect(e.beat).toBeGreaterThan(8);
  });
});

describe('heardBeat', () => {
  it('draws the output latency behind the clock while playing, on the clock otherwise', () => {
    const sound = { ...fakeSound(), outputLatency: () => 0.25 };
    const e = new StageEngine(sound);
    e.loadSong(song());
    e.setMode('perform');
    expect(heardBeat(e)).toBe(e.beat);
    e.start();
    run(e, 3);
    // 120 bpm: 0.5 s per beat, so 0.25 s is half a beat
    expect(heardBeat(e)).toBeCloseTo(e.beat - 0.5);
    e.pause();
    expect(heardBeat(e)).toBe(e.beat);
  });
});

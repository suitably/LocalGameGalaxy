import { describe, expect, it } from 'vitest';
import { resultModeOf } from '../../logic/songResults';
import { StageEngine } from '../StageEngine';
import { practiseBars, stopPractising } from '../transport';
import { fakeSound, run, song } from './fixtures';

const practice = (speed = 0.5) => {
  const e = new StageEngine(fakeSound());
  e.loadSong(song());
  e.setMode('practice');
  e.setSpeed(speed);
  return e;
};

describe('partial runs are not kept (#899)', () => {
  it('keeps a practice run played from start to end at one speed', () => {
    const e = practice();
    e.start();
    run(e, 60);
    expect(e.state).toBe('done');
    expect(resultModeOf(e)).toBe('practice');
  });

  it('does not keep a run whose guided practice loop ended mid-song', () => {
    const e = practice();
    practiseBars(e, 2, 3, 0.5);
    e.start();
    run(e, 20);
    stopPractising(e);
    run(e, 60);
    expect(e.state).toBe('done');
    expect(e.loop).toBeNull();
    expect(resultModeOf(e)).toBeNull();
  });

  it('does not keep a run with a jump past notes, even one made before the start', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    e.setMode('perform');
    e.seekTo(12);
    e.start();
    run(e, 30);
    expect(e.state).toBe('done');
    expect(resultModeOf(e)).toBeNull();
  });

  it('does not keep a run whose speed or mode changed after the first judged note', () => {
    const e = practice();
    e.start();
    run(e, 8);
    e.setSpeed(0.75);
    run(e, 60);
    expect(resultModeOf(e)).toBeNull();
    const f = practice();
    f.start();
    run(f, 8);
    f.setMode('perform');
    run(f, 60);
    expect(f.state).toBe('done');
    expect(resultModeOf(f)).toBeNull();
  });

  it('keeps a run after a jump before the first note or a speed change before playing', () => {
    const e = practice();
    e.seekTo(-1);
    e.setSpeed(0.75);
    e.start();
    run(e, 60);
    expect(e.state).toBe('done');
    expect(resultModeOf(e)).toBe('practice');
  });

  it('rates a performance chosen while a loop was set, before the start (#1621)', () => {
    const e = practice();
    e.setLoop(2, 2);
    e.setMode('perform');
    expect(e.loop).toBeNull();
    expect(e.beat).toBe(e.firstBeat);
    expect(e.partial).toBe(false);
    e.start();
    run(e, 30);
    expect(e.state).toBe('done');
    expect(e.players[0].stats.judged).toBe(16);
    expect(resultModeOf(e)).toBe('perform');
  });

  it('starts over when Perform is chosen while the loop is paused in its lead-in', () => {
    const e = practice();
    e.setLoop(2, 2);
    e.start();
    run(e, 0.5);
    e.pause();
    e.setMode('perform');
    expect([e.state, e.beat, e.partial]).toEqual(['idle', e.firstBeat, false]);
  });

  it.each([
    ['while the loop plays its lead-in', 0.5],
    ['once a note of the loop was judged', 3],
  ])('goes on from where it is when Perform is chosen %s', (_, seconds) => {
    const e = practice();
    e.setLoop(2, 2);
    e.start();
    run(e, seconds);
    const { beat } = e;
    e.setMode('perform');
    expect(e.loop).toBeNull();
    expect(e.state).toBe('playing');
    expect(e.beat).toBe(beat);
    expect(e.partial).toBe(true);
  });

  it('starts whole again with the next run', () => {
    const e = practice();
    e.start();
    run(e, 8);
    e.setSpeed(0.75);
    run(e, 60);
    expect(e.partial).toBe(true);
    e.start();
    expect(e.partial).toBe(false);
  });
});

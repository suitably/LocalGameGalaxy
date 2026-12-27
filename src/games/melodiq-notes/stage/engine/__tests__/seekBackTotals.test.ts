import { describe, expect, it } from 'vitest';
import { StageEngine } from '../StageEngine';
import { fakeSound, run, song } from './fixtures';

/** Plays the piano part's notes `from..to` (one per beat) on time at full speed. */
function play(e: StageEngine, from: number, to: number) {
  const notes = e.players[0].notes;
  for (let t = from; t <= to; t++) {
    run(e, (t - e.beat) * 0.5);
    e.hit(notes[t].lane);
  }
}

const performing = () => {
  const e = new StageEngine(fakeSound());
  e.loadSong(song());
  e.setMode('perform');
  e.start();
  return e;
};

describe('totals after a jump back (#1622)', () => {
  it('counts replayed notes once', () => {
    const whole = performing();
    play(whole, 0, 15);
    const e = performing();
    play(e, 0, 8);
    e.seekTo(0);
    expect(e.players[0].stats).toMatchObject({ judged: 0, score: 0, combo: 0, weightSum: 0 });
    play(e, 0, 15);
    expect(e.players[0].stats).toEqual(whole.players[0].stats);
    expect(e.players[0].stats.judged).toBe(16);
  });

  it('keeps the notes before the target, with their combo', () => {
    const e = performing();
    play(e, 0, 8);
    e.seekTo(4);
    expect(e.players[0].stats).toMatchObject({ judged: 4, score: 400, combo: 4, weightSum: 4 });
  });

  it('changes nothing when the jump goes forward', () => {
    const e = performing();
    play(e, 0, 8);
    const { score, judged } = e.players[0].stats;
    e.seekTo(12);
    expect(e.players[0].stats).toMatchObject({ score, judged });
  });
});

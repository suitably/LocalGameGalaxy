import { describe, expect, it } from 'vitest';
import type { ScoreNote } from '../../../../../modules/music-score';
import { StageEngine } from '../StageEngine';
import type { StageMode } from '../types';
import { fakeSound, run, song } from './fixtures';

/** A vocal part with a normal, a freestyle, a rap and a golden rap note, all written on C4. */
function singer(mode: StageMode) {
  const s = song();
  const kinds: ScoreNote['ultrastar'][] = [undefined, 'freestyle', 'rap', 'goldenRap'];
  s.parts = [
    {
      ...s.parts[0],
      guess: 'vocals',
      notes: kinds.map((ultrastar, i) => ({ t: i * 2, dur: 1, pitch: 60, ultrastar })),
    },
  ];
  const e = new StageEngine(fakeSound());
  e.loadSong(s);
  e.setMode(mode);
  e.start();
  return e;
}
const judged = (e: StageEngine) => e.players[0].notes.map((n) => n.judged);

describe('rap and freestyle notes of a karaoke .txt (#1626)', () => {
  it('counts rap at any pitch and never judges freestyle', () => {
    const e = singer('perform');
    e.setVoice(66, true); // far off every written pitch
    run(e, 30);
    expect(e.state).toBe('done');
    expect(judged(e)).toEqual(['miss', null, 'perfect', 'perfect']);
    expect(e.players[0].stats.judged).toBe(3);
    // a rap note has no pitch to be off from
    expect(e.players[0].notes[2].cents).toBeUndefined();
  });

  it('misses rap without a voice, still without judging freestyle', () => {
    const e = singer('perform');
    run(e, 30);
    expect(judged(e)).toEqual(['miss', null, 'miss', 'miss']);
  });

  it('learn mode passes freestyle and goes on at a rap note with any voice', () => {
    const e = singer('learn');
    e.setVoice(60, true);
    run(e, 2.2);
    e.setVoice(60, false);
    run(e, 5);
    // past the freestyle note at beat 2, waiting for the rap note at beat 4
    expect(e.beat).toBeCloseTo(4);
    expect(e.waitingFor?.pending[0].t).toBe(4);
    e.setVoice(71, true);
    run(e, 0.2);
    expect(e.beat).toBeGreaterThan(4);
  });

  it('plays the written pitch on the keys, whatever the kind', () => {
    const e = singer('perform');
    e.setSeat(0, { inst: 'keyboard' });
    expect(e.players[0].notes.every((n) => n.ultrastar === undefined)).toBe(true);
  });
});

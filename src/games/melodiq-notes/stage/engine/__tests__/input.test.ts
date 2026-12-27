import { describe, it, expect } from 'vitest';
import { StageEngine } from '../StageEngine';
import { fakeSound, run, song } from './fixtures';

describe('hitPitch sound', () => {
  it('plays the pitch on the instrument unless it is silent (microphone, MIDI sound off)', () => {
    const sound = fakeSound();
    const e = new StageEngine(sound);
    e.loadSong(song());
    e.hitPitch(64, true);
    expect(sound.notes).not.toContain(64);
    e.hitPitch(65);
    expect(sound.notes).toContain(65);
  });

  it('still lights the lane and judges a silent hit', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    e.start();
    for (let t = 0; t < 2.1; t += 0.02) e.tick(0.02);
    e.hitPitch(60, true);
    expect(e.players[0].notes[0].judged).toBe('learn');
    expect(e.players[0].pressed.has(60)).toBe(true);
  });
});

describe('microphone pitch with cents', () => {
  it('judges a hit 30 cents sharp or flat on the nearest semitone and keeps its cents', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    e.start();
    for (let t = 0; t < 2.1; t += 0.02) e.tick(0.02);
    e.hitPitch(60.3, true);
    const n = e.players[0].notes[0];
    expect(n.judged).toBe('learn');
    expect(n.cents).toBe(30);
    expect(e.players[0].pressed.has(60)).toBe(true);
  });

  it('keeps no cents for an exact MIDI pitch', () => {
    const e = new StageEngine(fakeSound());
    e.loadSong(song());
    e.start();
    for (let t = 0; t < 2.1; t += 0.02) e.tick(0.02);
    e.hitPitch(60, true);
    expect(e.players[0].notes[0].cents).toBeUndefined();
  });
});

describe('unison of two voices (#1620)', () => {
  const unison = () => {
    const s = song();
    s.parts[0].notes = [
      { t: 0, dur: 1, pitch: 60 },
      { t: 0, dur: 1, pitch: 60 },
      { t: 1, dur: 1, pitch: 62 },
    ];
    const e = new StageEngine(fakeSound());
    e.loadSong(s);
    return e;
  };

  it('is judged completely by one key press', () => {
    const e = unison();
    e.setMode('perform');
    e.start();
    run(e, 2);
    e.hit(60);
    run(e, 0.5);
    e.hit(62);
    run(e, 30);
    expect(e.state).toBe('done');
    expect(e.players[0].stats).toMatchObject({ judged: 2, weightSum: 2, maxCombo: 2 });
  });

  it('lets learn mode go on after one key press', () => {
    const e = unison();
    e.start();
    run(e, 3);
    expect(e.waitingFor).toBe(e.players[0]);
    e.hit(60);
    run(e, 0.1);
    expect(e.waitingFor).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import type { Note } from '../../logic/songVocals';
import { matchPitch } from './pitchMatch';
import { botNoteAt, singerLatencyMs } from './singerTiming';

const note = (start: number, pitch: number, type: Note['type'] = ':'): Note => ({
  type,
  start,
  duration: 2,
  pitch,
  text: 'la',
});

describe('singerLatencyMs', () => {
  it('adds the host microphone latency to singers on the host microphones only', () => {
    expect(singerLatencyMs({ deviceId: 'mic-1', latency: 30 }, 150)).toBe(180);
    expect(singerLatencyMs({ deviceId: 'mic-1' }, -20)).toBe(-20);
    expect(singerLatencyMs({ deviceId: 'phone-1', isRemote: true, latency: 90 }, 150)).toBe(90);
    expect(singerLatencyMs({ deviceId: 'BOT', latency: 0 }, 150)).toBe(0);
  });
});

describe('botNoteAt', () => {
  it('sings a MIDI note above 0 that hits, also at and below C4', () => {
    for (const pitch of [7, 0, -3, -12, -24]) {
      const notes = [note(0, pitch)];
      const sungNote = botNoteAt(notes, 1);
      expect(sungNote).toBe(60 + pitch);
      const match = matchPitch({
        notes,
        beat: 1,
        sungNote: sungNote ?? 0,
        deltaTimeMs: 20,
        beatDurationMs: 100,
        goldenNoteMultiplier: 2,
        scoreWeight: 1,
      });
      expect(match).toMatchObject({ kind: 'hit', rating: 'Perfect' });
    }
  });

  it('gives a rap note a voice and is silent between notes', () => {
    expect(botNoteAt([note(0, 0, 'R')], 1)).toBe(60);
    expect(botNoteAt([note(0, 5), note(6, 5)], 4)).toBeNull();
    expect(botNoteAt([], 0)).toBeNull();
  });
});

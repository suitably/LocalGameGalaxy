import { describe, expect, it } from 'vitest';
import { INSTRUMENT_ORDER, STAGE_INSTRUMENTS } from '../instruments';
import { startHint } from '../startHint';
import { localeT } from '../../../../../lib/testing/localeT';

describe('startHint', () => {
  it('names the computer keys where there are some', () => {
    expect(startHint(STAGE_INSTRUMENTS.keyboard, true)).toEqual({ key: 'keys_keyboard' });
    expect(startHint(STAGE_INSTRUMENTS.guitar, true)).toEqual({ key: 'keys_strings', count: 6 });
    expect(startHint(STAGE_INSTRUMENTS.bass, true)).toEqual({ key: 'keys_strings', count: 4 });
    expect(startHint(STAGE_INSTRUMENTS.drums, true)).toEqual({ key: 'keys_drums' });
    expect(startHint(STAGE_INSTRUMENTS.vocals, true)).toEqual({ key: 'keys_pitch' });
  });

  it('points at the screen on a touch device (#1379)', () => {
    expect(startHint(STAGE_INSTRUMENTS.keyboard, false)).toEqual({ key: 'touch_keys' });
    expect(startHint(STAGE_INSTRUMENTS.guitar, false)).toEqual({ key: 'touch_strings' });
  });

  it('has a text for every instrument, and for a stage without a local player', () => {
    const t = localeT('en');
    for (const computerKeys of [true, false])
      for (const kind of [...INSTRUMENT_ORDER, null]) {
        const { key } = startHint(kind && STAGE_INSTRUMENTS[kind], computerKeys);
        const id = `games.melodiq_notes.stage.${key}`;
        expect(t(id)).not.toBe(id);
      }
  });
});

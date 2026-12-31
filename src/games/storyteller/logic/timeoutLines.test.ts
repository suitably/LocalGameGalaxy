import { describe, expect, it } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import { DEFAULT_MODIFIER_SETTINGS } from './modifiers';
import { timeoutLine } from './timeoutLines';

const LISTS = { en: en.storyteller.timeoutLines, de: de.storyteller.timeoutLines };

describe('timeoutLine', () => {
  it('uses every line once before one comes again', () => {
    const lines = ['a', 'b', 'c'];
    expect([1, 2, 3, 4].map((turn) => timeoutLine(lines, turn))).toEqual(['b', 'c', 'a', 'b']);
  });

  it('gives nothing without a list: i18next returns the key of a missing text', () => {
    expect(timeoutLine('storyteller.timeoutLines', 1)).toBeNull();
    expect(timeoutLine([], 1)).toBeNull();
  });
});

describe('the lines in the locale files (#2452)', () => {
  it('are as many in both languages', () => {
    expect(LISTS.de).toHaveLength(LISTS.en.length);
  });

  it.each(Object.entries(LISTS))('are different and shown whole in blind mode: %s', (_, lines) => {
    expect(lines.length).toBeGreaterThanOrEqual(8);
    expect(new Set(lines).size).toBe(lines.length);
    const limit = DEFAULT_MODIFIER_SETTINGS.blindMode.visibleWordCount;
    expect(lines.filter((line) => line.split(/\s+/).length > limit)).toEqual([]);
  });
});

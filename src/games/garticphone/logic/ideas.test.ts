import { describe, expect, it } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import { nextIdea } from './ideas';

describe('nextIdea', () => {
  it('never repeats the last idea, whatever is drawn', () => {
    const ideas = ['a', 'b', 'c'];
    for (const last of ideas) {
      const drawn = [0, 0.49, 0.5, 0.999].map((r) => nextIdea(ideas, last, () => r));
      expect(drawn).not.toContain(last);
      expect(new Set(drawn).size).toBe(2);
    }
  });

  it('can draw every idea first, and any other after a text of the player', () => {
    const drawn = [0, 0.4, 0.999].map((r) => nextIdea(['a', 'b', 'c'], '', () => r));
    expect(drawn).toEqual(['a', 'b', 'c']);
  });

  it('gives the only idea again and nothing without ideas', () => {
    expect(nextIdea(['a'], 'a', () => 0)).toBe('a');
    expect(nextIdea([], '', () => 0)).toBe('');
  });
});

describe.each([
  ['en', en.gartic.ideas],
  ['de', de.gartic.ideas],
])('ideas in %s', (_language, ideas) => {
  it('has at least 60 different ideas that fit the field (#1377)', () => {
    expect(new Set(ideas).size).toBe(ideas.length);
    expect(ideas.length).toBeGreaterThanOrEqual(60);
    expect(ideas.filter((idea) => idea.length > 70)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { drumHelpKeys, drumKeyLabel } from '../drumKeyLabels';

const TOMS = ['KeyK', 'KeyL', 'Semicolon', 'Quote'];
const labels = (language: string, layout: Map<string, string> | null = null) =>
  TOMS.map((code) => drumKeyLabel(code, language, layout));

describe('drumKeyLabel (#2438)', () => {
  it('goes by the app language where the layout is unknown', () => {
    expect(labels('de')).toEqual(['K', 'L', 'Ö', 'Ä']);
    expect(labels('de-AT')).toEqual(['K', 'L', 'Ö', 'Ä']);
    expect(labels('en')).toEqual(['K', 'L', ';', "'"]);
  });

  it('goes by the keyboard layout where the browser tells it, in upper case', () => {
    const german = new Map([
      ['KeyK', 'k'],
      ['KeyL', 'l'],
      ['Semicolon', 'ö'],
      ['Quote', 'ä'],
    ]);
    const us = new Map([
      ['Semicolon', ';'],
      ['Quote', "'"],
    ]);
    expect(labels('en', german)).toEqual(['K', 'L', 'Ö', 'Ä']);
    expect(labels('de', us)).toEqual(['K', 'L', ';', "'"]);
  });

  it('falls back to the app language for a key the layout leaves out', () => {
    expect(labels('de', new Map([['Quote', '']]))).toEqual(['K', 'L', 'Ö', 'Ä']);
  });
});

it('names every drum key of the help line', () => {
  expect(drumHelpKeys((code) => drumKeyLabel(code, 'de', null))).toEqual({
    cymbal: 'D',
    hihat: 'F',
    snare: 'J',
    toms: 'K L Ö Ä',
    percussion: 'G',
  });
});

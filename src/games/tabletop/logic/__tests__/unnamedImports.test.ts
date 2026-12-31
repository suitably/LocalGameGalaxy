/** #2440: what an import without names is called; `logic/` has no text of its own language. */
import { describe, expect, it } from 'vitest';
import { validateAndSanitizeGame } from '../gameValidator';
import { parsePcioFile } from '../pcioParser';
import { parseServerGame } from '../tabletopServerApi';
import type { CardWidget } from '../types';

const card = { type: 'card', x: 10, y: 20 };
const file = (extra: object = {}) => JSON.stringify({ ...extra, widgets: { c1: card } });
const native = JSON.stringify({ name: ' ', supportedModes: ['solo'], table: {}, widgets: {} });

describe('a card without a label', () => {
  it('stays without one, so every device names it in its own language', async () => {
    const c1 = (await parsePcioFile(file())).widgets.c1 as CardWidget;
    expect(c1.label).toBeUndefined();
    expect(c1.frontContent).toEqual({ type: 'text', value: '' });
  });
});

describe('a game without a name', () => {
  it('gets the name the caller passes', async () => {
    const options = { fallbackName: 'Imported game' };
    expect((await parsePcioFile(file(), options)).name).toBe('Imported game');
    expect((await parsePcioFile(file({ name: '  ' }), options)).name).toBe('Imported game');
    expect((await parsePcioFile(native, options)).name).toBe('Imported game');
    expect((await parseServerGame('srv', file(), {}, 'Imported game')).name).toBe('Imported game');
    expect((await parseServerGame('srv', native, {}, 'Imported game')).name).toBe('Imported game');
  });

  it('prefers its own name, then the file name', async () => {
    const options = { defaultName: 'my-file', fallbackName: 'Imported game' };
    expect((await parsePcioFile(file({ name: 'Own' }), options)).name).toBe('Own');
    expect((await parsePcioFile(file(), options)).name).toBe('my-file');
  });

  it('keeps the id it had before, so stored tables are still found in every language', async () => {
    for (const name of ['Imported game', 'Importiertes Spiel']) {
      expect((await parsePcioFile(file(), { fallbackName: name })).id).toBe('importiertes-spiel');
      expect((await parseServerGame('srv', file(), {}, name)).legacyId).toBe('importiertes-spiel');
      expect(validateAndSanitizeGame({ name: '' }, name).id).toBe('unbenanntes-spiel');
    }
  });
});

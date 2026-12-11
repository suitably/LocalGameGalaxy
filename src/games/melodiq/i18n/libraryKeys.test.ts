import { describe, expect, it } from 'vitest';
import connectionSource from '../MelodiqConnection.tsx?raw';
import emptyStateSource from '../components/LibraryEmptyState.tsx?raw';
import { melodiqResources } from './index';

const COMPONENTS = {
  'MelodiqConnection.tsx': connectionSource,
  'LibraryEmptyState.tsx': emptyStateSource,
};
const KEY_PATTERN = /\bt\(\s*'([^']+)'\s*(,\s*['"`])?/g;

function lookup(tree: unknown, path: string[]): unknown {
  return path.reduce<unknown>(
    (node, part) =>
      node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined,
    tree,
  );
}

describe('melodiq library/connection i18n keys', () => {
  for (const [file, source] of Object.entries(COMPONENTS)) {
    const calls = [...source.matchAll(KEY_PATTERN)];

    it(`${file} uses only keys present in the en and de bundles, without inline defaults`, () => {
      expect(calls.length).toBeGreaterThan(0);
      for (const [, key, inlineDefault] of calls) {
        expect(inlineDefault, `inline default for ${key}`).toBeUndefined();
        const path = key.split('.');
        expect(typeof lookup(melodiqResources.en, path), `en ${key}`).toBe('string');
        expect(typeof lookup(melodiqResources.de, path), `de ${key}`).toBe('string');
      }
    });
  }

  it('no melodiq component, hook or gameplay file passes an inline default string to t()', () => {
    const sources = import.meta.glob<string>(
      ['../**/*.{ts,tsx}', '!../**/*.test.*', '!./index.ts'],
      {
        query: '?raw',
        import: 'default',
        eager: true,
      },
    );
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    for (const [file, source] of Object.entries(sources)) {
      for (const [, key, inlineDefault] of source.matchAll(KEY_PATTERN)) {
        expect(inlineDefault, `inline default for ${key} in ${file}`).toBeUndefined();
      }
    }
  });

  it('shows English text for the Lite Mode description', () => {
    expect(melodiqResources.en.melodiq.local_folder_desc).toMatch(/UltraStar songs/);
    expect(melodiqResources.de.melodiq.local_folder_desc).toMatch(/UltraStar-Songs/);
  });
});

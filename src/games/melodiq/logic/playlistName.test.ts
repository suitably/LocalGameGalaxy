import { describe, expect, it } from 'vitest';
import { normalizePlaylistName } from './playlistName';

describe('normalizePlaylistName', () => {
  it('trims surrounding whitespace', () => {
    expect(normalizePlaylistName('  Party mix \n')).toBe('Party mix');
  });

  it('keeps inner whitespace', () => {
    expect(normalizePlaylistName('A  B')).toBe('A  B');
  });

  it('returns null for empty or whitespace-only names', () => {
    expect(normalizePlaylistName('')).toBeNull();
    expect(normalizePlaylistName(' \t\n')).toBeNull();
  });
});

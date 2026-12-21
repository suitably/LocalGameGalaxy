import { describe, expect, it } from 'vitest';
import { decodeLuaString } from './luaValues';

describe('decodeLuaString', () => {
  it('decodes consecutive decimal byte escapes as UTF-8', () => {
    expect(decodeLuaString('"\\195\\164"')).toBe('ä');
    expect(decodeLuaString('"a\\xC3\\xA4b\\n"')).toBe('aäb\n');
  });
  it('falls back to Latin-1 for invalid UTF-8', () => {
    expect(decodeLuaString('"\\228"')).toBe('ä');
  });
});

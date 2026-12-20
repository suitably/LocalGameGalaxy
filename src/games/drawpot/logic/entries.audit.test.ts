import { describe, it, expect } from 'vitest';
import { parseEntries } from './entries';

describe('parseEntries audit', () => {
  it('keeps a name that ends in x + digits instead of treating it as a copy count', () => {
    expect(parseEntries('Alex 5')).toEqual(['Alex 5']);
  });
  it('keeps names like Max3', () => {
    expect(parseEntries('Max3')).toEqual(['Max3']);
  });
  it('still expands an explicit count', () => {
    expect(parseEntries('Team Red x3')).toEqual(['Team Red', 'Team Red', 'Team Red']);
  });
});

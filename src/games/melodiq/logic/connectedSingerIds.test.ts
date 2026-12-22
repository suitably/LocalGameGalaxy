import { afterEach, describe, expect, it } from 'vitest';
import { getConnectedSingerIds, setConnectedSingerIds } from './connectedSingerIds';

describe('connectedSingerIds', () => {
  afterEach(() => setConnectedSingerIds(null));

  it('is null until set, returns the set ids and can be reset', () => {
    expect(getConnectedSingerIds()).toBeNull();
    setConnectedSingerIds(new Set(['a']));
    expect(getConnectedSingerIds()).toEqual(new Set(['a']));
    setConnectedSingerIds(null);
    expect(getConnectedSingerIds()).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { isScreenPeer, screenDeviceId, splitScreenPeers } from './screenPeer';

describe('screen peers', () => {
  it('prefixes a device id once', () => {
    expect(screenDeviceId('abc')).toBe('screen-abc');
    expect(screenDeviceId('screen-abc')).toBe('screen-abc');
  });

  it('recognises screens by their device id only', () => {
    expect(isScreenPeer({ deviceId: 'screen-1' })).toBe(true);
    expect(isScreenPeer({ deviceId: 'phone-1' })).toBe(false);
    expect(isScreenPeer({})).toBe(false);
  });

  it('splits players from screens in order', () => {
    const peers = [
      { peerId: 'a', deviceId: 'd1' },
      { peerId: 'b', deviceId: 'screen-tv' },
      { peerId: 'c' },
    ];
    const { players, screens } = splitScreenPeers(peers);
    expect(players.map((p) => p.peerId)).toEqual(['a', 'c']);
    expect(screens.map((p) => p.peerId)).toEqual(['b']);
  });
});

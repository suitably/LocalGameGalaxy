import { describe, expect, it } from 'vitest';
import type { PendingLaunch } from '../../../modules/party';
import { guestStatus } from './guestStatus';

const HERE = {
  hostName: 'Anna',
  isHostHere: true,
  hostAway: false,
  brokerDown: false,
  chosen: null,
  seated: 2,
};
const WEREWOLF: PendingLaunch = { gameType: 'werewolf' };

describe('what a guest waits for (#2675)', () => {
  it('looks for the host until one is heard, then says that nobody hosts', () => {
    const nobody = { ...HERE, hostName: undefined, isHostHere: false };
    expect(guestStatus(nobody)).toEqual({ kind: 'looking' });
    expect(guestStatus({ ...nobody, hostAway: true })).toEqual({ kind: 'noHost' });
  });

  it('names the host whose device is silent, whatever they chose', () => {
    const silent = { ...HERE, hostAway: true, chosen: WEREWOLF };
    expect(guestStatus(silent)).toEqual({ kind: 'noHost', hostName: 'Anna' });
  });

  it('blames no host while this device reaches nobody', () => {
    const offline = { ...HERE, isHostHere: false, hostAway: true, brokerDown: true };
    expect(guestStatus(offline)).toEqual({ kind: 'looking' });
    expect(guestStatus({ ...HERE, brokerDown: true })).toEqual({ kind: 'choosing' });
  });

  it('says what comes next, and how many players are missing', () => {
    expect(guestStatus(HERE)).toEqual({ kind: 'choosing' });
    const next = { kind: 'next', game: WEREWOLF };
    expect(guestStatus({ ...HERE, chosen: WEREWOLF })).toEqual({
      ...next,
      missing: { here: 2, min: 4 },
    });
    expect(guestStatus({ ...HERE, chosen: WEREWOLF, seated: 4 })).toEqual({
      ...next,
      missing: null,
    });
  });

  it('knows an own table, but not a game of a newer app', () => {
    const own: PendingLaunch = { gameType: 'tabletop', gameId: 'my-own-game' };
    expect(guestStatus({ ...HERE, chosen: own }).kind).toBe('next');
    const newer = { gameType: 'not-known-yet' } as unknown as PendingLaunch;
    expect(guestStatus({ ...HERE, chosen: newer }).kind).toBe('choosing');
  });
});

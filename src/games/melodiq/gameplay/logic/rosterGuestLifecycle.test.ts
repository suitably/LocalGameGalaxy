import { describe, it, expect } from 'vitest';
import {
  isDisconnectedGuest,
  needsPeerAttach,
  peerMatchesPlayer,
  remoteConfigFromPeer,
  type RosterPlayer,
} from './rosterReconcile';
import type { PlayerConfig } from './sessionRoster';
import type { ActivePlayer } from '../../types';

const entry = (fields: Partial<ActivePlayer> = {}): ActivePlayer => ({
  profileId: '',
  deviceId: '',
  ...fields,
});
const player = (
  config: Partial<PlayerConfig>,
  extra: Partial<RosterPlayer> = {},
): RosterPlayer => ({
  config: { id: 'x', name: 'N', hue: 1, deviceId: '', ...config },
  ...extra,
});

describe('isDisconnectedGuest: disconnected and not listed by the host', () => {
  const peers = new Set(['here']);
  const guest = (f: Partial<PlayerConfig>, id?: string) =>
    player({ isRemote: true, id: 'g', deviceId: 'g', ...f }, { remotePeerId: id });

  it('removes a gone remote with id === deviceId when the list is null or does not name it', () => {
    expect(isDisconnectedGuest(guest({}, 'gone'), peers)).toBe(true);
    expect(isDisconnectedGuest(guest({}), peers, null)).toBe(true);
    expect(isDisconnectedGuest(guest({}, 'gone'), peers, undefined)).toBe(true);
    expect(isDisconnectedGuest(guest({}, 'gone'), peers, [entry({ profileId: 'z' })])).toBe(true);
  });

  it('keeps a connected phone, a local player and a profile singer (id != deviceId)', () => {
    expect(isDisconnectedGuest(guest({}, 'here'), peers)).toBe(false);
    expect(isDisconnectedGuest(guest({ isRemote: false }, 'gone'), peers)).toBe(false);
    expect(isDisconnectedGuest(guest({ id: 'prof' }, 'gone'), peers)).toBe(false);
  });

  it('keeps a phone the host list names (by id, device id or peer id) when it disconnects', () => {
    expect(isDisconnectedGuest(guest({}, 'gone'), peers, [entry({ profileId: 'g' })])).toBe(false);
    expect(isDisconnectedGuest(guest({}, 'gone'), peers, [entry({ deviceId: 'g' })])).toBe(false);
    expect(isDisconnectedGuest(guest({}, 'gone'), peers, [entry({ deviceId: 'gone' })])).toBe(
      false,
    );
  });

  it('a guest created from a peer, with or without a device id, leaves on disconnect', () => {
    const withDevice = remoteConfigFromPeer({ peerId: 'p', deviceId: 'dev', name: 'G', hue: 1 });
    expect(isDisconnectedGuest({ config: withDevice, remotePeerId: 'p' }, new Set())).toBe(true);
    const noDevice = remoteConfigFromPeer({ peerId: 'p', name: 'G', hue: 1 });
    expect(isDisconnectedGuest({ config: noDevice, remotePeerId: 'p' }, new Set())).toBe(true);
  });
});

describe('a phone that reconnects under a new peer id', () => {
  /** The C step of `usePeerRosterSync` for one peer, composed from the pure rules. */
  const step = (
    players: RosterPlayer[],
    peers: { peerId: string; deviceId: string; name: string; hue: number }[],
    list: ActivePlayer[] | null,
  ): RosterPlayer[] => {
    const next = [...players];
    for (const peer of peers) {
      const idx = next.findIndex((p) => peerMatchesPlayer(peer, p));
      if (idx !== -1) {
        if (needsPeerAttach(next[idx], peer)) {
          next[idx] = { ...next[idx], webRtcManager: {}, remotePeerId: peer.peerId };
        }
      } else if (list === null || list.some((e) => e.deviceId === peer.deviceId)) {
        next.push({
          config: remoteConfigFromPeer(peer),
          webRtcManager: {},
          remotePeerId: peer.peerId,
        });
      }
    }
    const ids = new Set(peers.map((p) => p.peerId));
    return next.filter((p) => !isDisconnectedGuest(p, ids, list));
  };
  const phone = (peerId: string) => ({ peerId, deviceId: 'dev', name: 'G', hue: 3 });

  it('without a host list: the guest leaves, then comes back with the same id (one player)', () => {
    let players = step([], [phone('p1')], null);
    expect(players.map((p) => p.config.id)).toEqual(['dev']);
    players = step(players, [], null);
    expect(players).toEqual([]);
    players = step(players, [phone('p2')], null);
    expect(players.map((p) => [p.config.id, p.remotePeerId])).toEqual([['dev', 'p2']]);
  });

  it('with a host list naming it: it stays on disconnect and is re-attached, not duplicated', () => {
    const list = [entry({ profileId: 'dev', deviceId: 'dev' })];
    let players = step([], [phone('p1')], list);
    players = step(players, [], list);
    expect(players).toHaveLength(1);
    players = step(players, [phone('p2')], list);
    expect(players.map((p) => [p.config.id, p.remotePeerId])).toEqual([['dev', 'p2']]);
  });

  it('with a host list that does not name it: the guest is not created or removed', () => {
    const list = [entry({ profileId: 'other', deviceId: 'other' })];
    expect(step([], [phone('p1')], list)).toEqual([]);
  });

  it('a new peer id arriving before the old one is dropped re-attaches the same player', () => {
    const first = step([], [phone('p1')], null);
    const again = step(first, [phone('p2')], null);
    expect(again.map((p) => [p.config.id, p.remotePeerId])).toEqual([['dev', 'p2']]);
  });
});

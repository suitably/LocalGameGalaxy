import { describe, it, expect } from 'vitest';
import {
  createRemoteConfig,
  findPeerForListEntry,
  isDisconnectedGuest,
  isPlayerListed,
  joinModeHidePitch,
  knownRemoteIds,
  listEntryConfigPatch,
  listEntryDrivesPlayer,
  listEntryMatchesPlayer,
  listedRemoteNeedsReveal,
  needsPeerAttach,
  peerMatchesPlayer,
  peerRefreshPatch,
  remoteConfigFromListEntry,
  remoteConfigFromPeer,
  senderMatchesPlayer,
  shouldUnhideOnTrackSelect,
  splitHostList,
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
const rnd = (v: number) => () => v;

describe('remote config construction (C4)', () => {
  it('createRemoteConfig adds the shared phone defaults', () => {
    expect(createRemoteConfig({ id: 'a', name: 'A', hue: 5, deviceId: 'd' })).toEqual({
      id: 'a',
      name: 'A',
      hue: 5,
      deviceId: 'd',
      volume: 1.0,
      muted: false,
      latency: 0,
      isRemote: true,
      hidePitch: false,
    });
  });

  it('from a list entry: id is profileId, else deviceId; deviceId falls back to the id', () => {
    const a = remoteConfigFromListEntry(
      entry({ profileId: 'prof', deviceId: 'dev', hue: 9 }),
      undefined,
    );
    expect([a.id, a.deviceId]).toEqual(['prof', 'dev']);
    const b = remoteConfigFromListEntry(entry({ profileId: 'prof', hue: 9 }), undefined);
    expect([b.id, b.deviceId]).toEqual(['prof', 'prof']);
    const c = remoteConfigFromListEntry(entry({ deviceId: 'dev', hue: 9 }), undefined);
    expect([c.id, c.deviceId]).toEqual(['dev', 'dev']);
  });

  it('from a list entry: name entry > peer > Phone User, hue entry > peer > random', () => {
    const peer = { peerId: 'p', name: 'Peer', hue: 77 };
    expect(
      remoteConfigFromListEntry(entry({ deviceId: 'd', name: 'E', hue: 3 }), peer),
    ).toMatchObject({ name: 'E', hue: 3 });
    expect(remoteConfigFromListEntry(entry({ deviceId: 'd' }), peer)).toMatchObject({
      name: 'Peer',
      hue: 77,
    });
    expect(remoteConfigFromListEntry(entry({ deviceId: 'd' }), undefined, rnd(0.5))).toMatchObject({
      name: 'Phone User',
      hue: 180,
    });
    expect(
      remoteConfigFromListEntry(
        entry({ deviceId: 'd' }),
        { peerId: 'p', name: '', hue: 0 },
        rnd(0.25),
      ),
    ).toMatchObject({
      name: 'Phone User',
      hue: 90,
    });
  });

  it('from a peer: id is the peer id, deviceId falls back to it, hue peer > random', () => {
    expect(remoteConfigFromPeer({ peerId: 'p', deviceId: 'd', name: 'Pe', hue: 12 })).toMatchObject(
      {
        id: 'p',
        deviceId: 'd',
        name: 'Pe',
        hue: 12,
      },
    );
    expect(remoteConfigFromPeer({ peerId: 'p', name: 'Pe' }, rnd(0.5))).toMatchObject({
      id: 'p',
      deviceId: 'p',
      hue: 180,
    });
  });

  it('findPeerForListEntry matches device id, peer id of device id, or peer id of profile id', () => {
    const peers = [
      { peerId: 'p1', deviceId: 'd1' },
      { peerId: 'p2' },
      { peerId: 'p3', deviceId: 'd3' },
    ];
    expect(findPeerForListEntry(entry({ deviceId: 'd1' }), peers)?.peerId).toBe('p1');
    expect(findPeerForListEntry(entry({ deviceId: 'p2' }), peers)?.peerId).toBe('p2');
    expect(findPeerForListEntry(entry({ profileId: 'p3', deviceId: 'zz' }), peers)?.peerId).toBe(
      'p3',
    );
    expect(findPeerForListEntry(entry({ deviceId: 'none' }), peers)).toBeUndefined();
  });
});

describe('same-person rules (C4)', () => {
  it('listEntryMatchesPlayer: profile id, or non-empty device id on config/peer', () => {
    const e = player({ id: 'prof', deviceId: 'dev' }, { remotePeerId: 'peer' });
    expect(listEntryMatchesPlayer(entry({ profileId: 'prof' }), e)).toBe(true);
    expect(listEntryMatchesPlayer(entry({ profileId: 'o', deviceId: 'dev' }), e)).toBe(true);
    expect(listEntryMatchesPlayer(entry({ profileId: 'o', deviceId: 'peer' }), e)).toBe(true);
    expect(listEntryMatchesPlayer(entry({ profileId: 'o', deviceId: 'other' }), e)).toBe(false);
    // empty device ids never match on their own
    expect(
      listEntryMatchesPlayer(entry({ profileId: 'o' }), player({ id: 'q', deviceId: '' })),
    ).toBe(false);
  });

  it('listEntryDrivesPlayer: an empty entry device id matches a player without device id (quirk)', () => {
    expect(
      listEntryDrivesPlayer(entry({ profileId: 'o' }), player({ id: 'q', deviceId: '' })),
    ).toBe(true);
    expect(
      listEntryDrivesPlayer(
        entry({ profileId: 'o', deviceId: 'd' }),
        player({ id: 'q', deviceId: 'x' }),
      ),
    ).toBe(false);
    expect(
      listEntryDrivesPlayer(
        entry({ profileId: 'o', deviceId: 'peer' }),
        player({ id: 'q', deviceId: 'x' }, { remotePeerId: 'peer' }),
      ),
    ).toBe(true);
  });

  it('peerMatchesPlayer: device id, peer id as device id, peer id as id; peer without device id', () => {
    const p = player({ id: 'id1', deviceId: 'dev1' });
    expect(peerMatchesPlayer({ peerId: 'x', deviceId: 'dev1' }, p)).toBe(true);
    expect(peerMatchesPlayer({ peerId: 'dev1' }, p)).toBe(true);
    expect(peerMatchesPlayer({ peerId: 'id1' }, p)).toBe(true);
    expect(peerMatchesPlayer({ peerId: 'x', deviceId: 'other' }, p)).toBe(false);
    expect(peerMatchesPlayer({ peerId: 'x' }, p)).toBe(false);
    // a peer without device id does not match a player with empty device id
    expect(peerMatchesPlayer({ peerId: 'x' }, player({ id: 'q', deviceId: '' }))).toBe(false);
  });

  it('senderMatchesPlayer: peer id or device id, never config.id', () => {
    const p = player({ id: 'id1', deviceId: 'dev1' }, { remotePeerId: 'peer1' });
    expect(senderMatchesPlayer('peer1', p)).toBe(true);
    expect(senderMatchesPlayer('dev1', p)).toBe(true);
    expect(senderMatchesPlayer('id1', p)).toBe(false);
  });
});

describe('host list changes (B)', () => {
  const players = [
    player({ id: 'ph', deviceId: 'phd', isRemote: true }, { remotePeerId: 'pp' }),
    player({ id: 'loc', deviceId: 'mic1', isRemote: false }),
  ];

  it('knownRemoteIds collects id, device id and peer id of remote players only', () => {
    expect([...knownRemoteIds(players)].sort()).toEqual(['ph', 'phd', 'pp']);
  });

  it('splitHostList flags, connected and known phones as remote', () => {
    const list = [
      entry({ profileId: 'a', deviceId: '' }),
      entry({ profileId: 'b', deviceId: 'bd', isRemote: true }),
      entry({ profileId: 'c', deviceId: 'cd' }),
      entry({ profileId: 'ph', deviceId: 'zz' }),
      entry({ profileId: '', deviceId: 'dd' }),
    ];
    const s = splitHostList(list, [{ peerId: 'cp', deviceId: 'cd' }], players);
    expect(list.map((p) => s.isRemote(p))).toEqual([false, true, true, true, false]);
    expect([...s.desiredLocalIds]).toEqual(['a', 'dd']);
    expect([...s.desiredRemoteKeys].sort()).toEqual(['b', 'bd', 'c', 'cd', 'ph', 'zz']);
  });

  it('isPlayerListed keeps a player by id, device id or peer id (removal otherwise)', () => {
    const s = {
      desiredLocalIds: new Set(['loc']),
      desiredRemoteKeys: new Set(['pp2', 'phd']),
    };
    expect(isPlayerListed(players[1], s)).toBe(true);
    expect(isPlayerListed(players[0], s)).toBe(true); // by device id
    expect(isPlayerListed(player({ id: 'g', deviceId: 'g' }, { remotePeerId: 'pp2' }), s)).toBe(
      true,
    );
    expect(isPlayerListed(player({ id: 'g', deviceId: 'g' }, { remotePeerId: 'nope' }), s)).toBe(
      false,
    );
    expect(isPlayerListed(player({ id: '', deviceId: '' }), s)).toBe(false);
  });

  it('listedRemoteNeedsReveal: remote with hidePitch not exactly false (undefined counts)', () => {
    expect(listedRemoteNeedsReveal({ ...players[0].config, hidePitch: true })).toBe(true);
    expect(listedRemoteNeedsReveal({ ...players[0].config, hidePitch: undefined })).toBe(true);
    expect(listedRemoteNeedsReveal({ ...players[0].config, hidePitch: false })).toBe(false);
    expect(listedRemoteNeedsReveal({ ...players[1].config, hidePitch: true })).toBe(false);
  });

  it('listEntryConfigPatch returns only differing mute/volume', () => {
    const cfg = { ...players[0].config, muted: false, volume: 1 };
    expect(listEntryConfigPatch(cfg, undefined)).toEqual({});
    expect(listEntryConfigPatch(cfg, entry({}))).toEqual({});
    expect(listEntryConfigPatch(cfg, entry({ muted: false, volume: 1 }))).toEqual({});
    expect(listEntryConfigPatch(cfg, entry({ muted: true, volume: 0.5 }))).toEqual({
      muted: true,
      volume: 0.5,
    });
  });
});

describe('peer changes (C)', () => {
  const peer = { peerId: 'p', name: 'Pe', hue: 10 };
  const cfg = (f: Partial<PlayerConfig>): PlayerConfig => ({
    id: 'p',
    name: 'Pe',
    hue: 10,
    deviceId: 'p',
    ...f,
  });

  it('peerRefreshPatch sets hidePitch = !wanted, name and hue', () => {
    expect(peerRefreshPatch(cfg({ hidePitch: false }), peer, true)).toEqual({
      changed: false,
      patch: {},
    });
    expect(peerRefreshPatch(cfg({ hidePitch: false }), peer, false)).toEqual({
      changed: true,
      patch: { hidePitch: true },
    });
    expect(peerRefreshPatch(cfg({ hidePitch: false, name: 'Old', hue: 1 }), peer, true)).toEqual({
      changed: true,
      patch: { name: 'Pe', hue: 10 },
    });
    // unset hidePitch counts as different from false
    expect(peerRefreshPatch(cfg({}), peer, true).patch).toEqual({ hidePitch: false });
  });

  it('peerRefreshPatch with a peer without hue reports a change each time and keeps the hue (quirk)', () => {
    expect(peerRefreshPatch(cfg({ hidePitch: false }), { peerId: 'p', name: 'Pe' }, true)).toEqual({
      changed: true,
      patch: { name: 'Pe' },
    });
  });

  it('needsPeerAttach: no manager or another peer id', () => {
    const m = {};
    expect(needsPeerAttach(player({}), peer)).toBe(true);
    expect(needsPeerAttach(player({}, { webRtcManager: m, remotePeerId: 'old' }), peer)).toBe(true);
    expect(needsPeerAttach(player({}, { webRtcManager: m, remotePeerId: 'p' }), peer)).toBe(false);
  });

  it('isDisconnectedGuest removes only a gone remote with id === deviceId', () => {
    const peers = new Set(['here']);
    const guest = (f: Partial<PlayerConfig>, id?: string) =>
      player({ isRemote: true, id: 'g', deviceId: 'g', ...f }, { remotePeerId: id });
    expect(isDisconnectedGuest(guest({}, 'gone'), peers)).toBe(true);
    expect(isDisconnectedGuest(guest({}), peers)).toBe(true);
    expect(isDisconnectedGuest(guest({}, 'here'), peers)).toBe(false);
    expect(isDisconnectedGuest(guest({ isRemote: false }, 'gone'), peers)).toBe(false);
    // from the active session (id != deviceId): stays
    expect(isDisconnectedGuest(guest({ id: 'prof' }, 'gone'), peers)).toBe(false);
  });

  it('a guest created from a peer WITH a device id is not removed on disconnect (quirk)', () => {
    const cfgFromPeer = remoteConfigFromPeer({ peerId: 'p', deviceId: 'dev', name: 'G', hue: 1 });
    expect(isDisconnectedGuest({ config: cfgFromPeer, remotePeerId: 'p' }, new Set())).toBe(false);
    const noDevice = remoteConfigFromPeer({ peerId: 'p', name: 'G', hue: 1 });
    expect(isDisconnectedGuest({ config: noDevice, remotePeerId: 'p' }, new Set())).toBe(true);
  });
});

describe('phone commands (D)', () => {
  const cfg = (f: Partial<PlayerConfig> = {}): PlayerConfig => ({
    id: 'id',
    name: 'N',
    hue: 1,
    deviceId: 'dev',
    ...f,
  });
  const listed = [entry({ profileId: 'id', deviceId: 'dev' })];

  it('track.select unhides a hidden phone only when the host list allows it', () => {
    expect(shouldUnhideOnTrackSelect(cfg({ hidePitch: true }), listed, 's')).toBe(true);
    expect(shouldUnhideOnTrackSelect(cfg({ hidePitch: true }), null, 's')).toBe(true);
    expect(
      shouldUnhideOnTrackSelect(cfg({ hidePitch: true }), [entry({ profileId: 'z' })], 's'),
    ).toBe(false);
    expect(shouldUnhideOnTrackSelect(cfg({ hidePitch: false }), listed, 's')).toBe(false);
    expect(shouldUnhideOnTrackSelect(cfg({}), listed, 's')).toBe(false);
  });

  it('session.join_mode hides spectators and unlisted phones; null when unchanged', () => {
    expect(joinModeHidePitch(cfg({ hidePitch: false }), listed, 's', true)).toBe(true);
    expect(joinModeHidePitch(cfg({ hidePitch: true }), listed, 's', true)).toBeNull();
    expect(joinModeHidePitch(cfg({ hidePitch: true }), listed, 's', false)).toBe(false);
    expect(
      joinModeHidePitch(cfg({ hidePitch: false }), [entry({ profileId: 'z' })], 's', false),
    ).toBe(true);
    expect(joinModeHidePitch(cfg({ hidePitch: true }), undefined, 's', false)).toBe(false);
    // unset hidePitch is not equal to false (quirk)
    expect(joinModeHidePitch(cfg({}), listed, 's', false)).toBe(false);
  });
});

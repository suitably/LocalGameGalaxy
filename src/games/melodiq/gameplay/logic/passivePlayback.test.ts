import { describe, expect, it } from 'vitest';
import { PlayerRuntime } from '../hooks/PlayerRuntime';
import type { PassivePlayerState } from '../../types';
import {
  applyPassiveSingerState,
  isOwnSinger,
  reconcilePassiveRoster,
  shouldRetryPassivePlay,
} from './passivePlayback';

const paused = { paused: true, ended: false };

describe('shouldRetryPassivePlay', () => {
  it('retries paused media while the host plays', () => {
    expect(shouldRetryPassivePlay(true, paused, 1000, 1000)).toBe(true);
  });

  it('does not touch media when the host is paused', () => {
    expect(shouldRetryPassivePlay(false, paused, 1000, 0)).toBe(false);
  });

  it('leaves playing media alone', () => {
    expect(shouldRetryPassivePlay(true, { paused: false, ended: false }, 1000, 0)).toBe(false);
  });

  it('does not restart a finished song', () => {
    expect(shouldRetryPassivePlay(true, { paused: true, ended: true }, 1000, 0)).toBe(false);
  });

  it('waits until the media element exists', () => {
    expect(shouldRetryPassivePlay(true, null, 1000, 0)).toBe(false);
  });

  it('waits for the retry interval', () => {
    expect(shouldRetryPassivePlay(true, paused, 999, 1000)).toBe(false);
  });
});

const remote = (id: string, extra: Partial<PassivePlayerState> = {}): PassivePlayerState => ({
  id,
  name: id,
  hue: 10,
  score: 0,
  trackScores: {},
  currentPitch: null,
  activeSegments: {},
  combo: 0,
  lastHit: null,
  ...extra,
});

describe('reconcilePassiveRoster', () => {
  it('returns null while the ids match', () => {
    const rt = new PlayerRuntime({ id: 'a', name: 'a', hue: 10 });
    expect(reconcilePassiveRoster([rt], [remote('a')])).toBeNull();
  });

  it('keeps known singers and adds the new one with its device id', () => {
    const a = new PlayerRuntime({ id: 'a', name: 'a', hue: 1 });
    const next = reconcilePassiveRoster(
      [a],
      [remote('a'), remote('b', { config: { deviceId: 'dev-b' } })],
    );
    expect(next).toHaveLength(2);
    expect(next![0]).toBe(a);
    expect(next![1].config).toMatchObject({ id: 'b', deviceId: 'dev-b', isRemote: true });
  });

  it('drops a singer that left', () => {
    const a = new PlayerRuntime({ id: 'a', name: 'a', hue: 1 });
    const b = new PlayerRuntime({ id: 'b', name: 'b', hue: 1 });
    expect(reconcilePassiveRoster([a, b], [remote('b')])).toEqual([b]);
  });
});

describe('applyPassiveSingerState', () => {
  it('copies scores and reports a newer hit once', () => {
    const rt = new PlayerRuntime({ id: 'a', name: 'a', hue: 1 });
    const lastHit = { rating: 'Perfect' as const, score: 5, timestamp: 10 };
    const state = remote('a', { score: 42, combo: 3, trackScores: { 0: 42 }, lastHit });
    expect(applyPassiveSingerState(rt, state)).toBe(lastHit);
    expect(rt).toMatchObject({ score: 42, combo: 3, trackScores: { 0: 42 }, lastHit });
    expect(applyPassiveSingerState(rt, state)).toBeNull();
  });
});

describe('applyPassiveSingerState sung segments', () => {
  it('takes over the sung segments the host sends', () => {
    const rt = new PlayerRuntime({ id: 'a', name: 'a', hue: 1 });
    const before = rt.segmentsRef.current;
    expect(applyPassiveSingerState(rt, remote('a', { sungSegments: { 0: [] } }))).toBeNull();
    expect(rt.segmentsRef.current).not.toBe(before);
  });
});

describe('isOwnSinger', () => {
  const rt = (name: string, deviceId: string) => ({
    config: new PlayerRuntime({ id: name, name, hue: 1, deviceId }).config,
  });

  it('matches by device id even when names are equal or renamed', () => {
    expect(isOwnSinger(rt('Sam', 'd1'), { deviceId: 'd1', name: 'Renamed' })).toBe(true);
    expect(isOwnSinger(rt('Sam', 'd2'), { deviceId: 'd1', name: 'Sam' })).toBe(false);
  });

  it('falls back to the name only for a runtime without a device id', () => {
    expect(isOwnSinger(rt('Sam', ''), { deviceId: 'd1', name: 'Sam' })).toBe(true);
    expect(isOwnSinger(rt('Kim', ''), { deviceId: 'd1', name: 'Sam' })).toBe(false);
  });
});

describe('reconcilePassiveRoster refresh', () => {
  it('refreshes name, hue and hidePitch of an existing singer', () => {
    const rt = new PlayerRuntime({ id: 'a', name: 'Old', hue: 1, isRemote: true });
    const next = reconcilePassiveRoster(
      [rt],
      [remote('a', { name: 'New', hue: 200, config: { hidePitch: true } })],
    );
    expect(next).not.toBeNull();
    expect(next![0]).toBe(rt);
    expect(rt.config).toMatchObject({ name: 'New', hue: 200, hidePitch: true });
  });

  it('returns null when nothing displayed changed', () => {
    const rt = new PlayerRuntime({ id: 'a', name: 'a', hue: 10, isRemote: true });
    expect(reconcilePassiveRoster([rt], [remote('a')])).toBeNull();
  });
});

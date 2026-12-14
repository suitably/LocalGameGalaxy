import { describe, it, expect } from 'vitest';
import { joinModeChange, trackSelectChange } from './rosterReconcile';
import type { PlayerConfig } from './sessionRoster';
import type { ActivePlayer } from '../../types';

const entry = (fields: Partial<ActivePlayer> = {}): ActivePlayer => ({
  profileId: '',
  deviceId: '',
  ...fields,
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
    expect(trackSelectChange(cfg({ hidePitch: true }), listed, 's')).toEqual({
      hidePitch: false,
      watchOnly: false,
    });
    expect(trackSelectChange(cfg({ hidePitch: true }), null, 's')).toEqual({
      hidePitch: false,
      watchOnly: false,
    });
    // unlisted: stays hidden
    expect(
      trackSelectChange(cfg({ hidePitch: true }), [entry({ profileId: 'z' })], 's'),
    ).toBeNull();
    expect(trackSelectChange(cfg({ hidePitch: false }), listed, 's')).toBeNull();
    expect(trackSelectChange(cfg({}), listed, 's')).toBeNull();
  });

  it('track.select clears watch-only (also when the phone is not listed yet)', () => {
    expect(trackSelectChange(cfg({ hidePitch: true, watchOnly: true }), listed, 's')).toEqual({
      hidePitch: false,
      watchOnly: false,
    });
    expect(
      trackSelectChange(
        cfg({ hidePitch: true, watchOnly: true }),
        [entry({ profileId: 'z' })],
        's',
      ),
    ).toEqual({ hidePitch: true, watchOnly: false });
  });

  it('session.join_mode: spectator sets watch-only and hides; singer clears it', () => {
    expect(joinModeChange(cfg({ hidePitch: false }), listed, 's', true)).toEqual({
      hidePitch: true,
      watchOnly: true,
    });
    expect(joinModeChange(cfg({ hidePitch: true, watchOnly: true }), listed, 's', true)).toBeNull();
    expect(joinModeChange(cfg({ hidePitch: true, watchOnly: true }), listed, 's', false)).toEqual({
      hidePitch: false,
      watchOnly: false,
    });
    expect(joinModeChange(cfg({ hidePitch: true }), undefined, 's', false)).toEqual({
      hidePitch: false,
      watchOnly: false,
    });
  });

  it('session.join_mode: an unlisted phone is hidden as singer; no change when already so', () => {
    const unlisted = [entry({ profileId: 'z' })];
    expect(joinModeChange(cfg({ hidePitch: false }), unlisted, 's', false)).toEqual({
      hidePitch: true,
      watchOnly: false,
    });
    expect(joinModeChange(cfg({ hidePitch: true }), unlisted, 's', false)).toBeNull();
  });

  it('session.join_mode: an unset hidePitch equals false', () => {
    expect(joinModeChange(cfg({}), listed, 's', false)).toBeNull();
  });
});

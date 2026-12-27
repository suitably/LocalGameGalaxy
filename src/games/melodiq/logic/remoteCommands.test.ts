import { describe, expect, it, vi } from 'vitest';
import {
  canSendRemoteCommand,
  commandValue,
  handleRemoteCommandEvent,
  joinModeOf,
  parseRemoteCommand,
  profileLatencyOf,
  trackIndexOf,
  REMOTE_COMMANDS,
  type RemoteCommandHostDeps,
} from './remoteCommands';

const cmd = (command: string, extra: Record<string, unknown> = {}) => ({
  type: 'remote.command',
  from: 'phone-1',
  command,
  ...extra,
});

describe('parseRemoteCommand', () => {
  it('accepts every known command', () => {
    for (const command of REMOTE_COMMANDS) {
      expect(parseRemoteCommand(cmd(command))?.command).toBe(command);
    }
  });

  it('rejects unknown commands, other types and a missing from', () => {
    expect(parseRemoteCommand(cmd('format_disk'))).toBeNull();
    expect(parseRemoteCommand(cmd('Play'))).toBeNull();
    expect(parseRemoteCommand({ ...cmd('play'), type: 'api_request' })).toBeNull();
    expect(parseRemoteCommand({ ...cmd('play'), from: '' })).toBeNull();
    expect(parseRemoteCommand({ type: 'remote.command', command: 'play' })).toBeNull();
    expect(parseRemoteCommand(null)).toBeNull();
  });

  it('keeps value and to only when present', () => {
    expect(parseRemoteCommand(cmd('play'))).toEqual({
      type: 'remote.command',
      from: 'phone-1',
      command: 'play',
    });
    expect(parseRemoteCommand(cmd('UPDATE_PROFILE', { value: 5, to: 'x' }))).toMatchObject({
      value: 5,
      to: 'x',
    });
  });
});

describe('value helpers', () => {
  it('reads latency and join mode', () => {
    const profile = parseRemoteCommand(cmd('UPDATE_PROFILE', { value: { latency: 42 } }))!;
    expect(profileLatencyOf(profile)).toBe(42);
    expect(profileLatencyOf(parseRemoteCommand(cmd('UPDATE_PROFILE'))!)).toBeUndefined();
    const join = parseRemoteCommand(cmd('session.join_mode', { value: { mode: 'spectator' } }))!;
    expect(joinModeOf(join)).toBe('spectator');
  });

  it('commandValue drops empty payloads', () => {
    expect(commandValue({})).toBeUndefined();
    expect(commandValue({ mode: 'singer' })).toEqual({ mode: 'singer' });
  });
});

describe('handleRemoteCommandEvent', () => {
  const setup = (role = 'admin') => {
    const deps: RemoteCommandHostDeps = {
      forward: vi.fn(),
      playCalibrationBeep: vi.fn(),
      selfId: 'host',
      getRole: () => role,
    };
    return { deps };
  };

  it('forwards playback commands with their value', () => {
    const { deps } = setup();
    handleRemoteCommandEvent(cmd('next'), deps);
    expect(deps.forward).toHaveBeenCalledWith('next', undefined);
  });

  it('plays the calibration beep locally', () => {
    const { deps } = setup();
    handleRemoteCommandEvent(cmd('CALIBRATE_BEEP'), deps);
    // what the phone's calibrator sends
    handleRemoteCommandEvent(cmd('CALIBRATE_PLAY_BEEP'), deps);
    expect(deps.playCalibrationBeep).toHaveBeenCalledTimes(2);
    expect(deps.playCalibrationBeep).toHaveBeenCalledWith(cmd('CALIBRATE_BEEP').from);
    expect(deps.forward).not.toHaveBeenCalled();
  });

  it('ignores unknown commands, targeted events and its own events', () => {
    const { deps } = setup();
    handleRemoteCommandEvent(cmd('rm_rf'), deps);
    handleRemoteCommandEvent(cmd('next', { to: 'other' }), deps);
    handleRemoteCommandEvent({ ...cmd('next'), from: 'host' }, deps);
    expect(deps.forward).not.toHaveBeenCalled();
  });
});

describe('canSendRemoteCommand (#837, graduated roles)', () => {
  const own = ['UPDATE_PROFILE', 'session.join_mode', 'CALIBRATE_PLAY_BEEP'] as const;
  const playback = ['play', 'pause', 'toggle', 'next', 'restart'] as const;

  it('lets an admin send everything', () => {
    for (const command of REMOTE_COMMANDS)
      expect(canSendRemoteCommand('admin', command)).toBe(true);
  });

  it('lets a queue manager control playback but not end the session', () => {
    for (const command of playback)
      expect(canSendRemoteCommand('queue_manager', command)).toBe(true);
    expect(canSendRemoteCommand('queue_manager', 'exit')).toBe(false);
  });

  it('limits singers, contributors and unknown roles to their own device', () => {
    for (const role of ['guest', 'queue_contributor', 'bogus']) {
      for (const command of own) expect(canSendRemoteCommand(role, command)).toBe(true);
      for (const command of [...playback, 'exit'] as const) {
        expect(canSendRemoteCommand(role, command)).toBe(false);
      }
    }
  });

  it('drops a command the sender may not send', () => {
    const forward = vi.fn();
    const deps: RemoteCommandHostDeps = {
      forward,
      playCalibrationBeep: vi.fn(),
      selfId: 'host',
      getRole: () => 'guest',
    };
    handleRemoteCommandEvent(cmd('exit'), deps);
    handleRemoteCommandEvent(cmd('next'), deps);
    expect(forward).not.toHaveBeenCalled();
  });
});

describe('track.select', () => {
  const select = (value: unknown) => parseRemoteCommand(cmd('track.select', { value }))!;

  it('reads the part index', () => {
    expect(trackIndexOf(select({ trackIndex: 1 }))).toBe(1);
    expect(trackIndexOf(select({ trackIndex: -1 }))).toBeUndefined();
    expect(trackIndexOf(select({ trackIndex: 0.5 }))).toBeUndefined();
    expect(trackIndexOf(select(undefined))).toBeUndefined();
  });

  it('is an own-device command for every role and not forwarded by the host handler', () => {
    expect(canSendRemoteCommand('guest', 'track.select')).toBe(true);
    const forward = vi.fn();
    handleRemoteCommandEvent(select({ trackIndex: 1 }), {
      forward,
      playCalibrationBeep: vi.fn(),
      selfId: 'host',
      getRole: () => 'guest',
    });
    expect(forward).not.toHaveBeenCalled();
  });
});

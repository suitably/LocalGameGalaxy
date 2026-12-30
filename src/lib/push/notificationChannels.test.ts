import { describe, expect, it } from 'vitest';
import {
  choiceForMethod,
  getDeviceChannelStatus,
  methodForChoice,
  recommendedChoice,
  shouldAskForChannel,
} from './notificationChannels';

describe('getDeviceChannelStatus', () => {
  it('is available while the browser has not been asked yet', () => {
    expect(getDeviceChannelStatus('prompt', false)).toBe('available');
    expect(getDeviceChannelStatus('default', false)).toBe('available');
  });

  it('is active once permission is granted, even if install detection says otherwise', () => {
    expect(getDeviceChannelStatus('granted', false)).toBe('active');
    expect(getDeviceChannelStatus('granted', true)).toBe('active');
  });

  it('asks for the home-screen install before anything else on iOS Safari', () => {
    expect(getDeviceChannelStatus('unsupported', true)).toBe('install-first');
    expect(getDeviceChannelStatus('default', true)).toBe('install-first');
  });

  it('reports a denied permission as blocked', () => {
    expect(getDeviceChannelStatus('denied', false)).toBe('blocked');
  });

  it('reports a missing notification API as unsupported', () => {
    expect(getDeviceChannelStatus('unsupported', false)).toBe('unsupported');
  });
});

describe('recommendedChoice', () => {
  it('recommends the device when it can be enabled or already is', () => {
    expect(recommendedChoice('available')).toBe('device');
    expect(recommendedChoice('active')).toBe('device');
  });

  it('recommends ntfy when the device channel cannot be turned on with one tap', () => {
    expect(recommendedChoice('install-first')).toBe('ntfy');
    expect(recommendedChoice('blocked')).toBe('ntfy');
    expect(recommendedChoice('unsupported')).toBe('ntfy');
  });
});

describe('methodForChoice', () => {
  it('makes ntfy the only channel when chosen', () => {
    expect(methodForChoice('ntfy', 'auto')).toBe('ntfy');
    expect(methodForChoice('ntfy', 'both')).toBe('ntfy');
  });

  it('makes the device the only channel when chosen', () => {
    expect(methodForChoice('device', 'ntfy')).toBe('auto');
    expect(methodForChoice('device', 'both')).toBe('auto');
  });

  it('keeps a stored method that already means the device', () => {
    expect(methodForChoice('device', 'auto')).toBe('auto');
    expect(methodForChoice('device', 'webpush')).toBe('webpush');
  });

  it('stores both channels when both are chosen', () => {
    expect(methodForChoice('both', 'auto')).toBe('both');
    expect(methodForChoice('both', 'ntfy')).toBe('both');
  });
});

describe('choiceForMethod', () => {
  it('shows what was chosen, whatever the device allows', () => {
    expect(choiceForMethod('ntfy', 'active')).toBe('ntfy');
    expect(choiceForMethod('both', 'blocked')).toBe('both');
    expect(choiceForMethod('webpush', 'blocked')).toBe('device');
  });

  it('shows the device for the default only once notifications are allowed', () => {
    expect(choiceForMethod('auto', 'active')).toBe('device');
    expect(choiceForMethod('auto', 'available')).toBeNull();
    expect(choiceForMethod('auto', 'blocked')).toBeNull();
  });
});

describe('shouldAskForChannel', () => {
  it('asks while nothing is decided', () => {
    expect(shouldAskForChannel('available', 'auto', false)).toBe(true);
    expect(shouldAskForChannel('blocked', 'auto', false)).toBe(true);
    expect(shouldAskForChannel('install-first', 'both', false)).toBe(true);
  });

  it('stays quiet once the device channel is on', () => {
    expect(shouldAskForChannel('active', 'auto', false)).toBe(false);
  });

  it('stays quiet once ntfy was chosen', () => {
    expect(shouldAskForChannel('available', 'ntfy', false)).toBe(false);
  });

  it('stays quiet after "Not now"', () => {
    expect(shouldAskForChannel('available', 'auto', true)).toBe(false);
  });
});

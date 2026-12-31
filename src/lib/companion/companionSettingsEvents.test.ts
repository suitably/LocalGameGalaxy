import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  concernsServerConnection,
  notifyCompanionSettingsChanged,
  onCompanionSettingsChanged,
  notifyServerConnectionChanged,
  onServerConnectionChanged,
} from './companionSettingsEvents';

describe('companionSettingsEvents', () => {
  let originalWindow: typeof globalThis.window;

  beforeEach(() => {
    originalWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = new EventTarget();
  });

  afterEach(() => {
    (globalThis as unknown as { window: unknown }).window = originalWindow;
  });

  it('delivers undefined when notified without detail', () => {
    const listener = vi.fn();
    onCompanionSettingsChanged(listener);
    notifyCompanionSettingsChanged();
    expect(listener).toHaveBeenCalledWith(undefined);
  });

  it('delivers the detail', () => {
    const listener = vi.fn();
    onCompanionSettingsChanged(listener);
    notifyCompanionSettingsChanged({ helperUrl: 'http://x' });
    expect(listener).toHaveBeenCalledWith({ helperUrl: 'http://x' });
  });

  it('stops delivering after unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = onCompanionSettingsChanged(listener);
    unsubscribe();
    notifyCompanionSettingsChanged();
    expect(listener).not.toHaveBeenCalled();
  });

  it('also receives the per-game event of gameId melodiq', () => {
    const listener = vi.fn();
    onCompanionSettingsChanged(listener);
    window.dispatchEvent(new Event('melodiq_settings_updated'));
    expect(listener).toHaveBeenCalledWith(undefined);
  });
});

describe('concernsServerConnection', () => {
  it.each([
    [undefined, true],
    [{ helperUrl: '' }, true],
    [{ enableHelper: false }, true],
    [{ helperToken: '' }, true],
    [{ forceReload: true }, true],
    [{ forceReload: false }, false],
    [{ signalingUrl: 'wss://x' }, false],
    [{}, false],
  ])('%o: %s', (detail, expected) => {
    expect(concernsServerConnection(detail)).toBe(expected);
  });
});

describe('notifyServerConnectionChanged', () => {
  beforeEach(() => vi.stubGlobal('window', new EventTarget()));
  afterEach(() => vi.unstubAllGlobals());

  it('reaches connection and settings listeners once each', () => {
    const connection = vi.fn();
    const settings = vi.fn();
    const stopConnection = onServerConnectionChanged(connection);
    onCompanionSettingsChanged(settings);
    notifyServerConnectionChanged();
    expect(connection).toHaveBeenCalledTimes(1);
    expect(settings).toHaveBeenCalledExactlyOnceWith(undefined);

    stopConnection();
    notifyServerConnectionChanged();
    expect(connection).toHaveBeenCalledTimes(1);
  });
});

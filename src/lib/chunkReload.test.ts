import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHUNK_RELOAD_WINDOW_MS,
  installChunkErrorRecovery,
  isChunkLoadError,
  reloadOnceForChunkError,
  shouldAutoReload,
} from './chunkReload';

describe('isChunkLoadError', () => {
  it('detects browser messages', () => {
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module: x.js'))).toBe(
      true,
    );
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: x'))).toBe(
      true,
    );
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError({ message: 'Unable to preload CSS for /a.css' })).toBe(true);
  });
  it('ignores other errors', () => {
    expect(isChunkLoadError(new Error('boom'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(42)).toBe(false);
  });
});

describe('shouldAutoReload', () => {
  it('allows the first reload', () => {
    expect(shouldAutoReload(null, 1000)).toBe(true);
    expect(shouldAutoReload(Number.NaN, 1000)).toBe(true);
  });
  it('blocks a second reload within the window', () => {
    expect(shouldAutoReload(1000, 1000 + CHUNK_RELOAD_WINDOW_MS - 1)).toBe(false);
  });
  it('allows again after the window', () => {
    expect(shouldAutoReload(1000, 1000 + CHUNK_RELOAD_WINDOW_MS)).toBe(true);
  });
});

describe('reloadOnceForChunkError', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leaves the app alone while offline and reloads once connected (#1718)', () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { reload } });
    // Without a store the reload is refused: it could not be remembered.
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: vi.fn() });
    vi.stubGlobal('navigator', { onLine: false });
    expect(reloadOnceForChunkError(1000)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { onLine: true });
    expect(reloadOnceForChunkError(1000)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('installChunkErrorRecovery', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reloads for a missing part of the app, but not for one that is loaded on demand (#2597)', () => {
    const reload = vi.fn();
    const page = Object.assign(new EventTarget(), { location: { reload } });
    vi.stubGlobal('window', page);
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: vi.fn() });
    vi.stubGlobal('navigator', { onLine: true });
    installChunkErrorRecovery();
    /** Vite's event for a failed import; true when its importer gets to see the error. */
    const fail = (file: string) => {
      const payload = new TypeError(`Failed to fetch dynamically imported module: ${file}`);
      const event = new Event('vite:preloadError', { cancelable: true });
      return page.dispatchEvent(Object.assign(event, { payload }));
    };
    expect(fail('https://app.example/assets/on-demand/subset-shared.chunk-a1.js')).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    expect(fail('https://app.example/assets/Game-a1.js')).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });
});

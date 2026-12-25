import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getIceServers } from './iceServers';
import {
  awaitTurnRelay,
  keepTurnRelayFresh,
  prefetchTurnRelay,
  REFRESH_BEFORE_EXPIRY_MS,
  resetTurnRelayCache,
  setDefaultRelayEnabled,
} from './turnRelay';
import { storage, STORAGE_KEYS } from '../storage';

const RELAY = { urls: ['turn:turn.cloudflare.com:3478'], username: 'u', credential: 'c' };
const relayResponse = (expiresAt: number) =>
  new Response(JSON.stringify({ iceServers: [RELAY, { urls: ['stun:x'] }], expiresAt }));
const hasRelay = () => getIceServers().some((s) => 'username' in s && s.username === 'u');

describe('Nexumia TURN relay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
    resetTurnRelayCache();
    storage.remove(STORAGE_KEYS.WEBRTC_DEFAULT_RELAY);
    storage.remove(STORAGE_KEYS.WEBRTC_TURN_SERVER);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('caches the relay and adds it to getIceServers()', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      relayResponse(Date.now() + 86_400_000),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(hasRelay()).toBe(false);
    await prefetchTurnRelay();
    expect(hasRelay()).toBe(true);
    await prefetchTurnRelay();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/turn$/);
  });

  it('refreshes within one hour of expiry and drops expired credentials', async () => {
    const fetchMock = vi.fn(async () => relayResponse(Date.now() + 2 * 3_600_000));
    vi.stubGlobal('fetch', fetchMock);
    await prefetchTurnRelay();
    vi.advanceTimersByTime(3_600_000 + 1000);
    await prefetchTurnRelay();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(3 * 3_600_000);
    expect(hasRelay()).toBe(false);
    expect(REFRESH_BEFORE_EXPIRY_MS).toBe(3_600_000);
  });

  it('keeps the relay of a running host valid for phones that join late (#1778)', async () => {
    const fetchMock = vi.fn(async () => relayResponse(Date.now() + 4 * 3_600_000));
    vi.stubGlobal('fetch', fetchMock);
    await prefetchTurnRelay();
    const stop = keepTurnRelayFresh();
    await vi.advanceTimersByTimeAsync(9 * 3_600_000);
    expect(hasRelay()).toBe(true);
    expect(fetchMock.mock.calls.length).toBeLessThan(6);
    stop();
    await vi.advanceTimersByTimeAsync(9 * 3_600_000);
    expect(hasRelay()).toBe(false);
  });

  it('shares one in-flight request', async () => {
    const fetchMock = vi.fn(async () => relayResponse(Date.now() + 86_400_000));
    vi.stubGlobal('fetch', fetchMock);
    await Promise.all([prefetchTurnRelay(), prefetchTurnRelay(), prefetchTurnRelay()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('swallows errors and non-ok answers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')));
    await expect(prefetchTurnRelay()).resolves.toBeUndefined();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 503 })),
    );
    await expect(prefetchTurnRelay()).resolves.toBeUndefined();
    expect(hasRelay()).toBe(false);
  });

  it('does nothing and adds no relay when the setting is off', async () => {
    const fetchMock = vi.fn(async () => relayResponse(Date.now() + 86_400_000));
    vi.stubGlobal('fetch', fetchMock);
    await prefetchTurnRelay();
    setDefaultRelayEnabled(false);
    resetTurnRelayCache();
    await prefetchTurnRelay();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(hasRelay()).toBe(false);
  });

  it('lets the user own TURN win over the cached relay', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => relayResponse(Date.now() + 86_400_000)),
    );
    await prefetchTurnRelay();
    storage.setJson(STORAGE_KEYS.WEBRTC_TURN_SERVER, {
      url: 'turn:own.example:3478',
      username: 'me',
      credential: 'pw',
    });
    expect(hasRelay()).toBe(false);
    expect(getIceServers().at(-1)).toMatchObject({ urls: 'turn:own.example:3478' });
  });

  it('stops waiting after 3 seconds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    let done = false;
    void awaitTurnRelay().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(2900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
  });
});

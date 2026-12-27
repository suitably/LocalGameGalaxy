/**
 * The Nexumia TURN relay: short-lived credentials from the hosted worker's `GET /api/turn`
 * (`cloudflare/turn.ts`), cached in memory. `getIceServers()` stays synchronous and reads
 * `getCachedRelay()`; call `prefetchTurnRelay()` (awaited via `awaitTurnRelay()`) before peers
 * are created. Without worker secrets the route answers 503 and no relay is used (STUN only).
 */
import { hostedApiOrigin } from '../hostedApi';
import { storage, STORAGE_KEYS } from '../storage';

interface CachedRelay {
  iceServers: RTCIceServer[];
  /** Millisecond epoch timestamp. */
  expiresAt: number;
}

/** Refresh when the credentials expire within this window. */
export const REFRESH_BEFORE_EXPIRY_MS = 60 * 60 * 1000;
/** Longest a connection start waits for the relay credentials. */
const RELAY_WAIT_MS = 3000;
/** How often a running host looks whether its credentials are due for a refresh. */
const KEEP_FRESH_INTERVAL_MS = 10 * 60 * 1000;

let cached: CachedRelay | null = null;
let inFlight: Promise<void> | null = null;

/** The relay switch in settings; on unless the user turned it off. */
export const isDefaultRelayEnabled = (): boolean =>
  storage.getJson<unknown>(STORAGE_KEYS.WEBRTC_DEFAULT_RELAY, true) !== false;

export const setDefaultRelayEnabled = (enabled: boolean): void => {
  storage.setJson(STORAGE_KEYS.WEBRTC_DEFAULT_RELAY, enabled);
};

/** Cached relay servers (TURN entries with credentials) while still valid, else `[]`. */
export function getCachedRelay(): RTCIceServer[] {
  return cached && cached.expiresAt > Date.now() ? cached.iceServers : [];
}

const isRelayEntry = (e: unknown): e is RTCIceServer => {
  if (!e || typeof e !== 'object') return false;
  const { urls, username, credential } = e as Record<string, unknown>;
  return (
    (typeof urls === 'string' || Array.isArray(urls)) &&
    typeof username === 'string' &&
    typeof credential === 'string'
  );
};

async function fetchRelay(): Promise<void> {
  const res = await fetch(
    `${hostedApiOrigin(import.meta.env.VITE_DRAWPOT_API as string | undefined)}/api/turn`,
    {
      cache: 'no-store',
    },
  );
  if (!res.ok) return;
  const data = (await res.json()) as { iceServers?: unknown; expiresAt?: unknown };
  const iceServers = Array.isArray(data.iceServers) ? data.iceServers.filter(isRelayEntry) : [];
  if (iceServers.length > 0 && typeof data.expiresAt === 'number') {
    cached = { iceServers, expiresAt: data.expiresAt };
  }
}

/**
 * Fetches the relay credentials unless the setting is off or the cache is still fresh. One
 * request at a time; every error is swallowed (the peers then use STUN only).
 */
export function prefetchTurnRelay(): Promise<void> {
  if (!isDefaultRelayEnabled()) return Promise.resolve();
  if (cached && cached.expiresAt - Date.now() > REFRESH_BEFORE_EXPIRY_MS) return Promise.resolve();
  inFlight ??= fetchRelay()
    .catch(() => {})
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** `prefetchTurnRelay()`, but resolves after at most `maxMs` so a slow worker never blocks. */
export async function awaitTurnRelay(maxMs = RELAY_WAIT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, maxMs);
  });
  try {
    await Promise.race([prefetchTurnRelay(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Refreshes the credentials in time while a host runs: phones also join hours after it started, and
 * `getIceServers()` leaves out expired ones. Returns the function that ends it.
 */
export function keepTurnRelayFresh(): () => void {
  const timer = setInterval(() => void prefetchTurnRelay(), KEEP_FRESH_INTERVAL_MS);
  return () => clearInterval(timer);
}

/** Test helper: forgets the cached relay. */
export function resetTurnRelayCache(): void {
  cached = null;
  inFlight = null;
}

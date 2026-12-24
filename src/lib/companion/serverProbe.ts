/**
 * Asks a companion server whether it runs and accepts a token [ID: LIB-COMPANION-PROBE]
 */
export type ServerProbe =
  /** `songs` is null for a server without the Melodiq plugin. */
  | { status: 'connected'; songs: number | null }
  | { status: 'unauthorized' }
  | { status: 'error'; code: number }
  | { status: 'timeout' }
  | { status: 'unreachable' };

const TIMEOUT_MS = 5000;
/** Belongs to the server itself. 403 means: the key is valid, it just may not manage the server. */
const CORE_PATH = '/api/room-listener';
/**
 * `/api/status` belongs to the Melodiq plugin, the next one to Tabletop; a server with neither
 * still checks the token on its core route. `/health` needs no token, so it comes last and only
 * counts for servers older than the core route.
 */
const PATHS = ['/api/status', '/api/tabletop/status', CORE_PATH, '/health'] as const;

/** Never throws. An answer that is not JSON comes from something else than a Nexumia server. */
export async function probeServer(
  serverUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ServerProbe> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const base = serverUrl.replace(/\/+$/, '');
  try {
    for (const path of PATHS) {
      const res = await fetchImpl(`${base}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
      if (res.status === 404) continue;
      if (res.status === 403 && path === CORE_PATH) return { status: 'connected', songs: null };
      if (res.status === 401 || res.status === 403) return { status: 'unauthorized' };
      if (!res.ok) return { status: 'error', code: res.status };
      const body = (await res.json()) as { count?: unknown } | null;
      return {
        status: 'connected',
        songs: path === '/api/status' ? Number(body?.count ?? 0) : null,
      };
    }
    return { status: 'error', code: 404 };
  } catch {
    return { status: controller.signal.aborted ? 'timeout' : 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

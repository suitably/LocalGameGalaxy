import type { Context, MiddlewareHandler } from 'hono';
import type { HonoEnv } from './types';

/** The caller's socket address (`unknown` when there is none, e.g. in `app.request` tests). */
export const clientIdOf = (c: Context<HonoEnv>): string => {
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)
    ?.incoming;
  return incoming?.socket?.remoteAddress || 'unknown';
};

/** Quoted and without control characters or line breaks: a device names itself, and could fake a line. */
const quote = (value: unknown): string =>
  JSON.stringify(
    String(value)
      .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')
      .slice(0, 300),
  );

/**
 * One log line that says who did what (#1755):
 * `[Audit] song.deleted by "Phone" (<key id>) from <address> id="…" folder="…"`.
 * Never pass a token or a code.
 */
export function audit(
  event: string,
  c: Context<HonoEnv>,
  details: Record<string, unknown> = {},
): void {
  const key = c.get('apiKey');
  // on the TLS port for paired hosts there is no token: the fingerprint named the caller
  const peer = (c as unknown as { get(name: 'peer'): { name: string } | undefined }).get('peer');
  const actor = key
    ? `${quote(key.name)} (${key.id})`
    : c.get('isMasterToken')
      ? 'master token'
      : peer
        ? `paired host ${quote(peer.name)}`
        : 'unknown';
  const rest = Object.entries(details).map(([name, value]) => ` ${name}=${quote(value)}`);
  console.log(`[Audit] ${event} by ${actor} from ${clientIdOf(c)}${rest.join('')}`);
}

const REJECTED_WINDOW_MS = 60_000;
const REJECTED_PER_WINDOW = 10;
const rejected = { windowStart: 0, count: 0 };

/** Logs a rejected token, at most ten a minute; the next minute says how many were left out. */
export function auditRejectedToken(c: Context<HonoEnv>): void {
  const now = Date.now();
  let skipped = 0;
  if (now - rejected.windowStart >= REJECTED_WINDOW_MS) {
    skipped = Math.max(0, rejected.count - REJECTED_PER_WINDOW);
    rejected.windowStart = now;
    rejected.count = 0;
  }
  rejected.count += 1;
  if (rejected.count > REJECTED_PER_WINDOW) return;
  audit('token.rejected', c, { path: c.req.path, ...(skipped ? { skippedBefore: skipped } : {}) });
}

/** For a route that edits a folder list: logs the folders that were really added or removed. */
export const auditFolders =
  (library: 'songs' | 'tabletop', list: () => string[]): MiddlewareHandler<HonoEnv> =>
  async (c, next) => {
    const before = list();
    await next();
    const after = list();
    for (const folder of after.filter((dir) => !before.includes(dir))) {
      audit('directory.added', c, { library, folder });
    }
    for (const folder of before.filter((dir) => !after.includes(dir))) {
      audit('directory.removed', c, { library, folder });
    }
  };

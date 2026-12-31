import type { Hono, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { HonoEnv } from './types';

/**
 * Limits on request bodies, checked before a route reads (and buffers) one (#1532). They stand
 * before the token check, so a route that takes more must check the token first and is left out.
 */
const MIB = 1024 * 1024;
/** Routes without a token. A draw pot may hold 64 Ki characters, of up to 4 bytes each. */
const PUBLIC_BYTES = 256 * 1024;
/** JSON of all other routes, e.g. a playlist or a list of jobs for a whole library. */
const DEFAULT_BYTES = 5 * MIB;

const PUBLIC_ROUTES = /^\/api\/(pair|share\/redeem|relay\/.*|drawpot(\/.*)?)$/;
/**
 * Limited after the token check: `/api/tabletop/*` by its plugin, song uploads and files to process
 * by their routes.
 */
const OWN_LIMIT =
  /^\/api\/(tabletop\/.*|songs\/[^/]+\/(files|video)|share\/process\/requests\/[^/]+\/files)$/;

/** Answers 413 to a request whose body is larger than `maxSize` bytes. */
export const limitBody = (maxSize: number): MiddlewareHandler<HonoEnv> =>
  bodyLimit({ maxSize, onError: (c) => c.json({ error: 'Request body too large' }, 413) });

export function registerBodyLimits(app: Hono<HonoEnv>): void {
  const publicLimit = limitBody(PUBLIC_BYTES);
  const defaultLimit = limitBody(DEFAULT_BYTES);
  app.use('*', (c, next) => {
    if (OWN_LIMIT.test(c.req.path)) return next();
    return (PUBLIC_ROUTES.test(c.req.path) ? publicLimit : defaultLimit)(c, next);
  });
}

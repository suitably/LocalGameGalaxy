import crypto from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { serverConfig } from '../config';
import { auditRejectedToken } from './audit';
import type { ApiKeyPermission, HonoEnv } from './types';

/** Constant-time string comparison for secrets. */
export const safeEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

/** Whether the caller's token is the stored one; config.json is edited by hand and may hold no text. */
const isToken = (given: string, stored: unknown): boolean =>
  typeof stored === 'string' && safeEqual(given, stored);

/** Token sent by the caller via `Authorization: Bearer …` or `?token=`, normalized; null if absent. */
export const getRequestToken = (c: Context<HonoEnv>): string | null => {
  const authHeader = c.req.header('Authorization') || c.req.header('authorization');
  const rawToken = authHeader || c.req.query('token');
  if (!rawToken) return null;
  return String(rawToken)
    .replace(/^Bearer\s+/i, '')
    .trim()
    .replace(/^["']|["']$/g, '');
};

export const requireAuth: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const cleanToken = getRequestToken(c);

  if (!cleanToken) {
    c.header('WWW-Authenticate', 'Bearer realm="melodiq"');
    return c.json({ error: 'Unauthorized. No Token provided.' }, 401);
  }

  c.set('isMasterToken', false);

  if (isToken(cleanToken, serverConfig.token)) {
    c.set('isMasterToken', true);
    return next();
  }

  const validApiKey = serverConfig.apiKeys.find((k) => isToken(cleanToken, k.token));
  if (validApiKey) {
    c.set('apiKey', validApiKey);
    if (validApiKey.allowManagement) {
      c.set('isMasterToken', true);
    }
    return next();
  }

  auditRejectedToken(c);
  c.header('WWW-Authenticate', 'Bearer realm="melodiq"');
  return c.json({ error: 'Unauthorized. Invalid Token.' }, 401);
};

export const requireMasterToken: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const isMaster = c.get('isMasterToken');
  const apiKey = c.get('apiKey');
  if (!isMaster && (!apiKey || !apiKey.allowManagement)) {
    return c.json({ error: 'Master Token or Management permission required' }, 403);
  }
  return next();
};

/** True for the master token (and management keys) or an API key that holds `permission`. */
export const hasPermission = (c: Context<HonoEnv>, permission: ApiKeyPermission): boolean =>
  c.get('isMasterToken') === true || c.get('apiKey')?.[permission] === true;

/** Who made the request: the API key, or the master token. Used to own server-side records. */
export const getRequester = (c: Context<HonoEnv>): { id: string; name: string } => {
  const apiKey = c.get('apiKey');
  return apiKey ? { id: apiKey.id, name: apiKey.name } : { id: 'master', name: 'Master' };
};

/** What the caller may do, for the app to show or hide controls (`/api/auth/me`, `/api/status`). */
export const describeCaller = (c: Context<HonoEnv>) => {
  const isAdmin = hasPermission(c, 'allowManagement');
  return {
    authenticated: true,
    isAdmin,
    allowManagement: isAdmin,
    allowSongDeletion: hasPermission(c, 'allowSongDeletion'),
    allowSongEditing: hasPermission(c, 'allowSongEditing'),
    role: isAdmin ? 'admin' : 'guest',
    name: getRequester(c).name,
  };
};

import type { MiddlewareHandler } from 'hono';
import { serverConfig } from '../../../config';
import { getRequestToken, requireAuth } from '../../../core/auth';
import type { HonoEnv } from '../../../core/types';
import { mediaKeys } from '../services/mediaKeys';

/** For `/media` only: a media key (#2159) or any token `requireAuth` takes. */
export const requireMediaAuth: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const token = getRequestToken(c);
  const isApiKey = (id: string) => serverConfig.apiKeys.some((key) => key.id === id);
  if (token && mediaKeys.accepts(token, isApiKey)) return next();
  return requireAuth(c, next);
};

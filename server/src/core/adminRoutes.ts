import type { Hono } from 'hono';
import { serverConfig } from '../config';
import { readJsonObject } from '../utils/body';
import { audit } from './audit';
import { describeCaller, requireAuth, requireMasterToken } from './auth';
import { registerFeedbackRoute } from './feedback';
import type { ApiKey, ApiKeyPermission, HonoEnv } from './types';

type ApiKeyBody = Partial<Pick<ApiKey, 'name' | ApiKeyPermission>>;

const keyDetails = ({ id, name, allowManagement }: ApiKey) => ({
  key: id,
  name,
  management: allowManagement,
});

/**
 * Routes of the server itself, whatever plugins run (#1512): `GET /api/auth/me`,
 * `/api/config/apikeys*` (management rights) and `POST /api/feedback`. `libraryState` is the song
 * scan state, which `/api/auth/me` has always answered along with the rights.
 */
export function registerAdminRoutes(
  app: Hono<HonoEnv>,
  libraryState: () => { scanning: boolean; count: number },
): void {
  for (const path of ['/api/auth/me', '/api/config/apikeys/*', '/api/feedback']) {
    app.use(path, requireAuth);
  }

  app.get('/api/auth/me', (c) => c.json({ ...libraryState(), ...describeCaller(c) }));

  app.get('/api/config/apikeys', requireMasterToken, (c) => {
    return c.json(serverConfig.apiKeys);
  });

  app.post('/api/config/apikeys', requireMasterToken, async (c) => {
    const body = await readJsonObject<ApiKeyBody>(c);
    const {
      name,
      allowManagement,
      allowSongDeletion,
      allowTabletopSaves,
      allowTabletopTemplates,
      allowTabletopGameDeletion,
      allowSongEditing,
    } = body;
    const newKey = serverConfig.createApiKey(name, allowManagement, allowSongDeletion, {
      allowTabletopSaves,
      allowTabletopTemplates,
      allowTabletopGameDeletion,
      allowSongEditing,
    });
    audit('apikey.created', c, keyDetails(newKey));
    return c.json(newKey);
  });

  app.put('/api/config/apikeys/:id', requireMasterToken, async (c) => {
    const id = c.req.param('id');
    const body = await readJsonObject<ApiKeyBody>(c);
    const updatedKey = serverConfig.updateApiKey(id, body);
    if (updatedKey) {
      audit('apikey.changed', c, keyDetails(updatedKey));
      return c.json(updatedKey);
    } else {
      return c.json({ error: 'API Key not found' }, 404);
    }
  });

  app.delete('/api/config/apikeys/:id', requireMasterToken, (c) => {
    const id = c.req.param('id');
    const key = serverConfig.apiKeys.find((k) => k.id === id);
    if (key && serverConfig.deleteApiKey(id)) {
      audit('apikey.deleted', c, keyDetails(key));
      return c.json({ success: true });
    } else {
      return c.json({ error: 'API Key not found' }, 404);
    }
  });

  registerFeedbackRoute(app);
}

import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { logger } from 'hono/logger';
import type { ServerConfig, HonoEnv } from './types';
import { hasLibrary, hasPlugin } from './activePlugins';
import { registerAdminRoutes } from './adminRoutes';
import { registerBodyLimits } from './bodyLimits';
import { redactQuery } from './logSecrets';
import { loadPlugins } from './pluginLoader';
import { pairingStore, registerPairingRoutes } from './pairing';
import { registerRoomListenerRoutes } from './roomListener';
import { serverConfig } from '../config';
import { SIGNALING_PATH } from './signaling';
import { SERVER_VERSION } from './version';
import { registerShareRoutes } from '../plugins/share';
import { grantStore } from '../plugins/share/grants';
import { HostPairing } from '../plugins/share/pairing';
import { trustStore } from './hostLink/trustStore';
import { shareStore } from '../plugins/share/store';
import { registerSharePullRoutes } from '../plugins/share/pullRoutes';
import { registerDiscoveryRoutes } from '../plugins/share/discoveryRoutes';
import { pullManager } from '../plugins/share/pullManager';
import { processService } from '../plugins/share/process/service';
import { registerAskRoutes } from '../plugins/share/process/askRoutes';
import { processRunner } from '../plugins/share/process/runner';
import { registerRemoteLibrary } from '../plugins/share/remote/routes';
import { remoteLibrary } from '../plugins/share/remote/library';
import { SongDownload } from '../plugins/share/remote/download';
import { AutoSeparation } from '../plugins/share/auto/service';
import { registerAutoRoutes } from '../plugins/share/auto/routes';
import { onSongDownloaded } from '../plugins/melodiq/services/downloadEvents';
import { getScanState, initialScan } from '../plugins/melodiq/services/scanner';

export async function createGalaxyServer(config: ServerConfig): Promise<Hono<HonoEnv>> {
  const app = new Hono<HonoEnv>();

  // Middleware: Logger & CORS. Media addresses carry the caller's key, so the log hides it (#2195).
  app.use(
    '*',
    logger((line) => console.log(redactQuery(line))),
  );

  // Private Network Access (PNA) header
  app.use('*', async (c, next) => {
    c.header('Access-Control-Allow-Private-Network', 'true');
    await next();
  });

  app.use(
    '*',
    cors({
      origin: (reqOrigin, c) => {
        // draw pot links are opened on any device, from any app origin (plugins/drawpot)
        if (c.req.path === '/api/drawpot' || c.req.path.startsWith('/api/drawpot/')) {
          return reqOrigin || '*';
        }
        if (
          !config.allowedOrigins ||
          config.allowedOrigins.length === 0 ||
          config.allowedOrigins.includes('*')
        ) {
          return reqOrigin || '*';
        }
        if (config.allowedOrigins.includes(reqOrigin)) {
          return reqOrigin;
        }
        // Always allow localhost and private network development origins
        if (
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin) ||
          /^https?:\/\/(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(
            reqOrigin,
          )
        ) {
          return reqOrigin;
        }
        return null;
      },
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'X-Requested-With',
        'X-Admin-Key',
        'X-Room-Token',
      ],
      exposeHeaders: ['Content-Length', 'X-Requested-With', 'X-Total-Count', 'X-Page', 'X-Limit'],
      maxAge: 86400,
    }),
  );

  // JSON only: a song list is megabytes, mostly the same address parts again (#2591). Media and
  // event streams go out as they are. The list carries the caller's own key, which compression
  // could leak only if others could make requests with it; it is never sent by a cookie.
  app.use('/api/*', compress({ contentTypeFilter: /^application\/json\b/i }));

  // after CORS, so the browser can read a 413
  registerBodyLimits(app);

  // Last-resort handler: generic JSON body, details only in the server log
  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    console.error(`[Server] Unhandled error on ${c.req.method} ${c.req.path}:`, err);
    return c.json({ error: 'Internal Server Error' }, 500);
  });

  // Health & Server Info
  app.get('/health', (c) => c.json({ status: 'ok', uptime: process.uptime() }));
  app.get('/api/info', (c) =>
    c.json({
      name: 'LocalGameGalaxy Backend Kernel',
      version: SERVER_VERSION,
      activePlugins: config.activePlugins,
      // Path of the built-in WebRTC signaling tracker (WebSocket) on this server.
      signaling: SIGNALING_PATH,
      // Port and key fingerprint for paired hosts (ADR-0015), while that port is open.
      hostLink: config.hostLinkInfo?.() ?? undefined,
    }),
  );

  // One-time pairing: the app trades a code for an API key, so nobody copies the token by hand.
  // A paired device is the owner's app, so its key may manage the server (revocable per key).
  registerPairingRoutes(app, config.pairingStore ?? pairingStore, (name) =>
    serverConfig.createApiKey(name, true, false, {
      allowTabletopSaves: true,
      allowTabletopTemplates: true,
      allowTabletopGameDeletion: true,
      allowSongEditing: true,
    }),
  );

  // Room listener (ADR-0014 path A): tells the paired host page how to reach the helper.
  registerRoomListenerRoutes(app, config.roomListenerInfo ?? (() => null));

  // Rights of the caller, API keys and feedback: on every server, whatever plugins run
  registerAdminRoutes(app, getScanState);

  // Songs of the owner's other devices, in Melodiq's library: before the plugins' routes
  const songs = hasPlugin(config.activePlugins, 'melodiq');
  if (songs) {
    const library = config.remoteLibrary ?? remoteLibrary;
    registerRemoteLibrary(app, library, new SongDownload(library));
  }

  // Load requested plugins
  await loadPlugins(app, config);

  // Library sharing with one other device on the LAN (ADR-0015); only where a library exists. What
  // it offers and takes, the loaded plugins have registered (`plugins/share/kinds.ts`).
  if (hasLibrary(config.activePlugins)) {
    const grants = config.grantStore ?? grantStore;
    const pairing = new HostPairing(grants, trustStore, () => config.hostLinkInfo?.() ?? null);
    registerShareRoutes(
      app,
      config.shareStore ?? shareStore,
      grants,
      config.processService ?? processService,
      pairing,
    );
    registerSharePullRoutes(app, config.pullManager ?? pullManager, pairing);
    registerDiscoveryRoutes(app, config.hostDiscovery);
    // vocal separation on another device, and doing it by itself: only for a song library
    if (songs) {
      const runner = config.processRunner ?? processRunner;
      const auto = config.autoSeparation ?? new AutoSeparation({ runner });
      registerAskRoutes(
        app,
        runner,
        (songId) => auto.cancelled(songId),
        (songId) => auto.asked(songId),
      );
      registerAutoRoutes(app, auto);
      onSongDownloaded((songId, wantsStems) => auto.downloaded(songId, wantsStems));
      // requests that were open when the server stopped go on, once the library is read
      void initialScan().then(() => {
        runner.resume();
        auto.start();
      });
    }
  }

  return app;
}

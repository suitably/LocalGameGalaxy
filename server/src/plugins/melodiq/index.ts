import type { Hono } from 'hono';
import type { GalaxyPlugin, HonoEnv, ServerConfig } from '../../core/types';
import { SERVER_VERSION } from '../../core/version';
import { requireAuth } from './middleware/auth';
import { requireMediaAuth } from './middleware/mediaAuth';
import { songsRouter } from './routes/songs';
import { mediaRouter } from './routes/media';
import { usdbRouter } from './routes/usdb';
import { separatorRouter } from './routes/separator';
import { configRouter } from './routes/config';
import { songLibraryRouter } from './routes/songLibrary';
import { songFilesRouter } from './routes/songFiles';
import { notesMigrationRouter } from './routes/notesMigration';
import { registerShareKind } from '../share/kinds';
import { songShare } from './shareSongs';
import { initialScan } from './services/scanner';
import { persistJobs } from './services/jobStore';
import { migrateNotesPiecesOnce } from './services/notesMigration';
import { restoreJobQueues } from './services/queueManager';

export const melodiqPlugin: GalaxyPlugin = {
  id: 'melodiq',
  name: 'Melodiq Karaoke Media Server',
  version: '2.0.0',
  description:
    'Song library scanner, metadata reader, USDB downloads, stem separation, and audio streaming for Melodiq',

  init(app: Hono<HonoEnv>, _config: ServerConfig) {
    // Root info endpoint (matches Express GET /)
    app.get('/', (c) =>
      c.json({
        name: 'Nexumia Server',
        version: SERVER_VERSION,
        status: 'running',
      }),
    );

    // Mount Melodiq Auth Middleware
    const melodiqAuthPaths = [
      '/api/songs',
      '/api/songs/*',
      '/api/status',
      '/api/media-key',
      '/api/usdb/*',
      '/api/youtube/*',
      '/api/separator/*',
      '/api/config/*',
      '/api/melodiq/library/*',
      '/api/browse',
      '/api/notes/*',
    ];

    for (const p of melodiqAuthPaths) {
      app.use(p, requireAuth);
    }
    app.use('/media', requireMediaAuth);

    // Mount sub-routers
    app.route('/', songsRouter);
    app.route('/', songFilesRouter);
    app.route('/', notesMigrationRouter);
    app.route('/', mediaRouter);
    app.route('/', usdbRouter);
    app.route('/', separatorRouter);
    app.route('/', configRouter);
    app.route('/', songLibraryRouter);

    registerShareKind(songShare);

    // Download and separator jobs that were queued or running when the server stopped (#943)
    restoreJobQueues();

    // Initial song library scan, then the one-time move of the old Notes library into song
    // folders (#568)
    initialScan()
      .then(() => migrateNotesPiecesOnce())
      .catch((e: unknown) =>
        console.warn('[Notes] Library migration failed:', e instanceof Error ? e.message : e),
      );
  },

  // running jobs are saved as running, so the next start runs them again
  destroy: () => persistJobs(),
};

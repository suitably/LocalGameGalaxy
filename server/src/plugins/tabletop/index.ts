import type { GalaxyPlugin } from '../../core/types';
import { requireAuth, requireMasterToken } from '../../core/auth';
import { limitBody } from '../../core/bodyLimits';
import { tabletopGamesRouter } from './routes/games';
import { tabletopMediaRouter } from './routes/media';
import { tabletopConfigRouter } from './routes/config';
import { tabletopWorkshopRouter } from './routes/workshop';
import { tabletopWorkshopLibraryRouter } from './routes/workshopLibrary';
import { MAX_GAME_BODY_BYTES, tabletopLibraryRouter } from './routes/library';
import { tabletopSavesRouter } from './routes/saves';
import { registerShareKind } from '../share/kinds';
import { gameShare } from './shareGames';
import { scanGames } from './services/scanner';

export const tabletopPlugin: GalaxyPlugin = {
  id: 'tabletop',
  name: 'Tabletop BYOG Server',
  version: '1.0.0',
  description: 'Bring Your Own Games — scans local directories and streams assets',
  init: (app) => {
    // Every tabletop route needs a valid token; changing directories needs management rights.
    app.use('/api/tabletop/*', requireAuth);
    app.use('/tabletop/media', requireAuth);
    app.use('/tabletop/stored-asset', requireAuth);
    app.use('/tabletop/proxy-image', requireAuth);
    app.use('/api/tabletop/config/*', requireMasterToken);
    app.use('/api/tabletop/*', limitBody(MAX_GAME_BODY_BYTES));

    // Mount routes
    app.route('/', tabletopGamesRouter);
    app.route('/', tabletopLibraryRouter);
    app.route('/', tabletopSavesRouter);
    app.route('/', tabletopMediaRouter);
    app.route('/', tabletopConfigRouter);
    app.route('/', tabletopWorkshopRouter);
    app.route('/', tabletopWorkshopLibraryRouter);
    registerShareKind(gameShare);
    // Initial scan
    scanGames();
  },
};

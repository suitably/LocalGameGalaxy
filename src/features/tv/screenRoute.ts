/** Which routes are a big screen that nobody holds in the hand [ID: LIB-SCREEN-ROUTE] */
import { gameRegistry } from '../../lib/gameRegistry';
import { acceptScreenRoute } from '../../lib/tvPairing';
import { TV_START_PATH } from './useTvStartRedirect';

/** The TV start page, a game's TV route or a read-only TV screen (tabletop `?role=screen`). */
export const isScreenRoute = (path: string, search: string): boolean =>
  path === TV_START_PATH ||
  acceptScreenRoute(path + search) !== null ||
  gameRegistry.getGames().some((g) => g.standaloneRoutes?.some((r) => r.path === path));

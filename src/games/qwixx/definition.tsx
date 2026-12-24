/**
 * Catalogue entry of Qwixx (ADR-0011) [ID: CATALOG-QWIXX]
 *
 * Importing this file pulls in no page code; the page loads lazily.
 */
import CasinoIcon from '@mui/icons-material/CasinoRounded';
import { defineGame, lazyNamed } from '../../lib/catalog/defineGame';
import { savedGame } from '../../lib/catalog/savedGame';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { isRunningTable } from './logic/savedTable';
import type { PlayerSheet } from './logic/types';

const Page = lazyNamed(() => import('./index'), 'QwixxGame');

export const definition = defineGame({
  id: 'qwixx',
  route: 'games/qwixx',
  i18n: 'games.qwixx',
  title: 'Farbreihen',
  kind: 'game',
  area: 'dice',
  color: 'orange',
  modes: ['pass_and_play', 'party_room'],
  listing: 'dice',
  party: { gameType: 'qwixx' },
  icon: <CasinoIcon sx={{ fontSize: 72, mb: 2 }} />,
  component: <Page />,
  hasSavedGame: savedGame(STORAGE_KEYS.QWIXX_MY_SHEET, (sheet: PlayerSheet) =>
    isRunningTable(sheet, storage.getJson(STORAGE_KEYS.QWIXX_LOCAL_TABLE, null)),
  ),
});

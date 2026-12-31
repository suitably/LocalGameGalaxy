/**
 * Catalogue entry of TuneTrace (ADR-0011) [ID: CATALOG-TUNETRACE]
 *
 * Importing this file pulls in no page code; the page loads lazily.
 */
import HeadphonesIcon from '@mui/icons-material/HeadphonesRounded';
import { defineGame, lazyNamed } from '../../lib/catalog/defineGame';

const Page = lazyNamed(() => import('./index'), 'TuneTraceGame');

export const definition = defineGame({
  id: 'tunetrace',
  route: 'games/tunetrace',
  i18n: 'games.tunetrace',
  title: 'TuneTrace',
  kind: 'game',
  area: 'music',
  modes: ['solo', 'pass_and_play'],
  listing: 'hub',
  icon: <HeadphonesIcon sx={{ fontSize: 72, mb: 2 }} />,
  component: <Page />,
});

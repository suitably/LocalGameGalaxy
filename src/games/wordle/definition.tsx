/**
 * Catalogue entry of Wordle (ADR-0011) [ID: CATALOG-WORDLE]
 *
 * Importing this file pulls in no page code; the page loads lazily.
 */
import i18n from 'i18next';
import AbcIcon from '@mui/icons-material/AbcRounded';
import TuneIcon from '@mui/icons-material/TuneRounded';
import { defineGame, lazyNamed } from '../../lib/catalog/defineGame';
import { hasStartedDaily } from './logic/dailyKey';

const Page = lazyNamed(() => import('./index'), 'WordleEntry');
const GameplaySection = lazyNamed(
  () => import('./settings/WordleGameplaySection'),
  'WordleGameplaySection',
);

export const definition = defineGame({
  id: 'wordle',
  route: 'games/wordle',
  i18n: 'games.wordle',
  title: 'Wortraten',
  kind: 'game',
  area: 'puzzle',
  modes: ['solo', 'party_room'],
  listing: 'hub',
  party: { gameType: 'wordle', descKey: 'games.wordle.party_description' },
  icon: <AbcIcon sx={{ fontSize: 72, mb: 2 }} />,
  component: <Page />,
  hasSavedGame: () => hasStartedDaily(i18n.language || 'de'),
  settings: {
    sections: [
      {
        id: 'gameplay',
        titleKey: 'settings.sections.gameplay',
        icon: <TuneIcon color="primary" />,
        component: GameplaySection,
      },
    ],
  },
});

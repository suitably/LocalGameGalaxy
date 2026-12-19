/**
 * Catalogue entry of Melodiq (ADR-0011) [ID: CATALOG-MELODIQ]
 *
 * Importing this file pulls in no page code; the pages load lazily.
 */
import GraphicEqIcon from '@mui/icons-material/GraphicEqRounded';
import PeopleIcon from '@mui/icons-material/PeopleRounded';
import SmartphoneIcon from '@mui/icons-material/SmartphoneRounded';
import TuneIcon from '@mui/icons-material/TuneRounded';
import { defineGame, lazyNamed } from '../../lib/catalog/defineGame';
import { SongsProvider } from './hooks/useSongs';
import { SettingsProvider } from './hooks/SettingsContext';

const load = () => import('./index');
const MelodiqGame = lazyNamed(load, 'MelodiqGame');
const MelodiqQueue = lazyNamed(load, 'MelodiqQueue');
const MelodiqTV = lazyNamed(load, 'MelodiqTV');
const ProfilesSection = lazyNamed(
  () => import('./settings/MelodiqProfilesSection'),
  'MelodiqProfilesSection',
);
const GameplaySection = lazyNamed(
  () => import('./settings/MelodiqGameplaySection'),
  'MelodiqGameplaySection',
);
const ClientSection = lazyNamed(
  () => import('./settings/MelodiqClientSection'),
  'MelodiqClientSection',
);

export const definition = defineGame({
  id: 'melodiq',
  route: 'games/melodiq',
  // The host keeps playing and serving phones and the TV from anywhere in the app (#888)
  keepAlive: true,
  i18n: 'games.melodiq',
  title: 'Melodiq',
  kind: 'game',
  area: 'music',
  modes: ['party_room'],
  listing: 'hub',
  party: {
    gameType: 'melodiq',
    descKey: 'party.melodiq_desc',
    route: ({ roomId, isHost, trackers }) =>
      isHost
        ? `/games/melodiq?room=${roomId}`
        : `/games/melodiq?role=client&party=${roomId}${trackers.map((t) => `&tracker=${encodeURIComponent(t)}`).join('')}`,
  },
  icon: <GraphicEqIcon sx={{ fontSize: 72, mb: 2 }} />,
  component: <MelodiqGame />,
  nestedRoutes: [
    {
      path: 'games/melodiq/queue',
      component: (
        <SongsProvider>
          <MelodiqQueue />
        </SongsProvider>
      ),
    },
  ],
  standaloneRoutes: [{ path: '/games/melodiq/tv', component: <MelodiqTV /> }],
  // Mounted app-wide (TV sync, storage load), not only under the Melodiq routes (#843)
  appProvider: SettingsProvider,
  settings: {
    sections: [
      {
        id: 'profiles',
        titleKey: 'settings.sections.profiles',
        icon: <PeopleIcon color="primary" />,
        component: ProfilesSection,
        // local singer profiles for the host device; a phone has one profile (client section)
        audience: 'host',
      },
      {
        id: 'gameplay',
        titleKey: 'settings.sections.gameplay',
        icon: <TuneIcon color="primary" />,
        component: GameplaySection,
        audience: 'host',
      },
      {
        id: 'client',
        titleKey: 'settings.sections.client',
        icon: <SmartphoneIcon color="primary" />,
        component: ClientSection,
        audience: 'client',
      },
    ],
  },
});

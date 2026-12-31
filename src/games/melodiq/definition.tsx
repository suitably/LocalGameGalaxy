/**
 * Catalogue entry of Melodiq (ADR-0011) [ID: CATALOG-MELODIQ]
 *
 * Importing this file pulls in no page code; the pages load lazily.
 */
import GraphicEqIcon from '@mui/icons-material/GraphicEqRounded';
import LyricsIcon from '@mui/icons-material/LyricsRounded';
import PeopleIcon from '@mui/icons-material/PeopleRounded';
import QueueMusicIcon from '@mui/icons-material/QueueMusicRounded';
import SmartphoneIcon from '@mui/icons-material/SmartphoneRounded';
import StarsIcon from '@mui/icons-material/StarsRounded';
import TuneIcon from '@mui/icons-material/TuneRounded';
import TvIcon from '@mui/icons-material/TvRounded';
import VolumeUpIcon from '@mui/icons-material/VolumeUpRounded';
import { Navigate } from 'react-router-dom';
import { defineGame, lazyNamed } from '../../lib/catalog/defineGame';
import { SettingsProvider } from './hooks/SettingsContext';

const load = () => import('./index');
const MelodiqGame = lazyNamed(load, 'MelodiqGame');
const MelodiqTV = lazyNamed(load, 'MelodiqTV');
const ProfilesSection = lazyNamed(
  () => import('./settings/MelodiqProfilesSection'),
  'MelodiqProfilesSection',
);
const loadHostSections = () => import('./settings/MelodiqHostSections');
const SoundSection = lazyNamed(loadHostSections, 'MelodiqSoundSection');
const LyricsSection = lazyNamed(loadHostSections, 'MelodiqLyricsSection');
const ScreenSection = lazyNamed(loadHostSections, 'MelodiqScreenSection');
const ScoringSection = lazyNamed(loadHostSections, 'MelodiqScoringSection');
const SongListSection = lazyNamed(loadHostSections, 'MelodiqSongListSection');
const AdvancedSection = lazyNamed(loadHostSections, 'MelodiqAdvancedSection');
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
  // The queue is the drawer of the player bar; its former page stays as an address (#2364)
  nestedRoutes: [
    { path: 'games/melodiq/queue', component: <Navigate to="/games/melodiq" replace /> },
  ],
  standaloneRoutes: [{ path: '/games/melodiq/tv', component: <MelodiqTV /> }],
  // Mounted app-wide (TV sync, storage load), not only under the Melodiq routes (#843)
  appProvider: SettingsProvider,
  settings: {
    // Most used first: the host opens these from the gear in the middle of a party (#2365)
    sections: [
      {
        id: 'sound',
        titleKey: 'melodiq.settings_panel.sections.sound',
        icon: <VolumeUpIcon color="primary" />,
        component: SoundSection,
        audience: 'host',
      },
      {
        id: 'profiles',
        titleKey: 'settings.sections.profiles',
        icon: <PeopleIcon color="primary" />,
        component: ProfilesSection,
        // local singer profiles for the host device; a phone has one profile (client section)
        audience: 'host',
      },
      {
        id: 'lyrics',
        titleKey: 'melodiq.settings_panel.sections.lyrics',
        icon: <LyricsIcon color="primary" />,
        component: LyricsSection,
        audience: 'host',
      },
      {
        id: 'screen',
        titleKey: 'melodiq.settings_panel.sections.screen',
        icon: <TvIcon color="primary" />,
        component: ScreenSection,
        audience: 'host',
      },
      {
        id: 'scoring',
        titleKey: 'melodiq.settings_panel.sections.scoring',
        icon: <StarsIcon color="primary" />,
        component: ScoringSection,
        audience: 'host',
      },
      {
        id: 'songlist',
        titleKey: 'melodiq.settings_panel.sections.songlist',
        icon: <QueueMusicIcon color="primary" />,
        component: SongListSection,
        audience: 'host',
      },
      {
        id: 'advanced',
        titleKey: 'melodiq.settings_panel.advanced',
        descriptionKey: 'melodiq.settings_panel.advanced_desc',
        icon: <TuneIcon color="primary" />,
        component: AdvancedSection,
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

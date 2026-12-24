/**
 * Catalogue entry of Whisperword / Flüsterwort (ADR-0011) [ID: CATALOG-WHISPERWORD]
 *
 * Importing this file pulls in no page code; the page loads lazily.
 */
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOverRounded';
import { defineGame, lazyNamed } from '../../lib/catalog/defineGame';
import { savedGame } from '../../lib/catalog/savedGame';
import { STORAGE_KEYS } from '../../lib/storage';
import { isSavedWhisperwordRound } from './logic/savedRound';

const Page = lazyNamed(() => import('./index'), 'WhisperwordGame');

export const definition = defineGame({
  id: 'whisperword',
  route: 'games/whisperword',
  i18n: 'games.whisperword',
  title: 'Flüsterwort',
  kind: 'game',
  area: 'party',
  modes: ['pass_and_play'],
  listing: 'hub',
  icon: <RecordVoiceOverIcon sx={{ fontSize: 72, mb: 2 }} />,
  component: <Page />,
  hasSavedGame: savedGame(STORAGE_KEYS.WHISPERWORD_ROUND, isSavedWhisperwordRound),
});

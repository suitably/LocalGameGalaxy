/**
 * Who plays with timelines and how many songs win [ID: GAME-TUNETRACE-TIMELINE-SETUP]
 */
import React from 'react';
import { Card, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { StartGameBar } from '../../../components/games/StartGameBar';
import { SettingToggleGroup } from '../../../components/settings/SettingControls';
import {
  PlayerManagerCard,
  SETUP_CARD_PADDING,
  type UseLobbyPlayersResult,
} from '../../../modules/player-management';
import { countFresh, MAX_TIMELINE_PLAYERS, songsNeeded, TARGETS } from '../logic/timeline';
import type { DecadePlayers } from '../hooks/useDecadePlayers';
import type { Deck } from '../logic/types';
import { DecadeCard } from './DecadeCard';

interface TimelineSetupProps {
  deck: Deck;
  lobby: UseLobbyPlayersResult;
  decade: DecadePlayers;
  target: number;
  onTarget: (target: number) => void;
  onStart: () => void;
}

export const TimelineSetup: React.FC<TimelineSetupProps> = ({
  deck,
  lobby,
  decade,
  target,
  onTarget,
  onStart,
}) => {
  const { t } = useTranslation();
  const { players } = lobby;
  const songs = countFresh(deck);
  const needed = songsNeeded(players.length, target);
  const name = deck.name ?? t('games.tunetrace.playlists.unnamed', { id: deck.id });

  return (
    <>
      <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
        <Typography variant="h6" component="h2">
          {t('games.tunetrace.timeline.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          {t('games.tunetrace.timeline.deck', { name, count: songs })}
        </Typography>
        <SettingToggleGroup
          title={t('games.tunetrace.timeline.target')}
          value={target}
          options={TARGETS.map((value) => ({ value, label: String(value) }))}
          onChange={onTarget}
          description={t('games.tunetrace.timeline.target_hint')}
        />
      </Card>
      <PlayerManagerCard
        players={players}
        onAddPlayer={lobby.addPlayer}
        onRemovePlayer={(player, index) => lobby.removePlayer(index ?? player)}
        onRenamePlayer={decade.renamePlayer}
        minPlayers={1}
        maxPlayers={MAX_TIMELINE_PLAYERS}
        description={t('games.tunetrace.timeline.players_hint', { max: MAX_TIMELINE_PLAYERS })}
      />
      {players.length > 0 && <DecadeCard names={players.map((p) => p.name)} decade={decade} />}
      <StartGameBar
        label={t('common.start')}
        disabled={!players.length || songs < needed}
        hint={
          songs < needed && t('games.tunetrace.timeline.too_few', { count: songs, needed, target })
        }
        onClick={onStart}
      />
    </>
  );
};

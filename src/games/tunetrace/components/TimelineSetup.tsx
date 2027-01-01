/**
 * Who plays with timelines and whether against each other or together [ID: GAME-TUNETRACE-TIMELINE-SETUP]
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
import type { DecadePlayers } from '../hooks/useDecadePlayers';
import { countFresh, LIVES, MAX_TIMELINE_PLAYERS, songsNeeded, TARGETS } from '../logic/timeline';
import { bestTogether } from '../logic/togetherBest';
import type { Deck, TimelineRules } from '../logic/types';
import { DecadeCard } from './DecadeCard';

interface TimelineSetupProps {
  deck: Deck;
  lobby: UseLobbyPlayersResult;
  decade: DecadePlayers;
  rules: TimelineRules;
  onMode: (mode: TimelineRules['mode']) => void;
  onTarget: (target: number) => void;
  onStart: () => void;
}

const MODES = ['versus', 'together'] as const;

export const TimelineSetup: React.FC<TimelineSetupProps> = ({
  deck,
  lobby,
  decade,
  rules,
  onMode,
  onTarget,
  onStart,
}) => {
  const { t } = useTranslation();
  const { players } = lobby;
  const songs = countFresh(deck);
  const needed = songsNeeded(players.length, rules);
  const best = bestTogether(deck.id);
  const tooFew = () =>
    rules.mode === 'versus'
      ? t('games.tunetrace.timeline.too_few', { count: songs, needed, target: rules.target })
      : t('games.tunetrace.together.too_few', { count: songs, needed });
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
          ariaLabel={t('games.tunetrace.timeline.mode')}
          value={rules.mode}
          options={MODES.map((value) => ({
            value,
            label: t(`games.tunetrace.timeline.mode_${value}`),
          }))}
          onChange={onMode}
          description={
            rules.mode === 'together'
              ? t('games.tunetrace.together.hint', { lives: LIVES })
              : undefined
          }
        />
        {rules.mode === 'versus' && (
          <SettingToggleGroup
            title={t('games.tunetrace.timeline.target')}
            value={rules.target}
            options={TARGETS.map((value) => ({ value, label: String(value) }))}
            onChange={onTarget}
            description={t('games.tunetrace.timeline.target_hint')}
          />
        )}
        {rules.mode === 'together' && best > 0 && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t('games.tunetrace.together.best', { count: best })}
          </Typography>
        )}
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
        hint={songs < needed && tooFew()}
        onClick={onStart}
      />
    </>
  );
};

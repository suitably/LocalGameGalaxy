/**
 * Who plays with timelines, against each other or together, and how fast [ID: GAME-TUNETRACE-TIMELINE-SETUP]
 */
import React from 'react';
import { Box, Card, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { StartGameBar } from '../../../components/games/StartGameBar';
import { SettingSwitch, SettingToggleGroup } from '../../../components/settings/SettingControls';
import {
  addPlayerToLobby,
  PlayerManagerCard,
  removePlayerFromLobby,
  renamePlayerInLobby,
  SETUP_CARD_PADDING,
  type LobbyPlayerItem,
  type UseLobbyPlayersResult,
} from '../../../modules/player-management';
import type { DecadePlayers } from '../hooks/useDecadePlayers';
import type { TimelineTeams } from '../hooks/useTimelineTeams';
import { DEFAULT_CHIPS, START_CHIPS } from '../logic/chips';
import type { Pace } from '../logic/pace';
import { hasEmptyTeam } from '../logic/teams';
import { countFresh, LIVES, MAX_TIMELINE_PLAYERS, songsNeeded, TARGETS } from '../logic/timeline';
import { bestTogether } from '../logic/togetherBest';
import type { Deck, TimelineRules } from '../logic/types';
import { DecadeCard } from './DecadeCard';
import { PaceSettings } from './PaceSettings';
import { TeamCard } from './TeamCard';

interface TimelineSetupProps {
  deck: Deck;
  lobby: UseLobbyPlayersResult;
  teams: TimelineTeams;
  decade: DecadePlayers;
  rules: TimelineRules;
  onMode: (mode: TimelineRules['mode']) => void;
  onTarget: (target: number) => void;
  /** Null for a game without chips. */
  onStartChips: (chips: number | null) => void;
  pace: Pace;
  onPace: (pace: Pace) => void;
  onStart: () => void;
}

const MODES = ['versus', 'together'] as const;

export const TimelineSetup: React.FC<TimelineSetupProps> = ({
  deck,
  lobby,
  teams,
  decade,
  rules,
  onMode,
  onTarget,
  onStartChips,
  pace,
  onPace,
  onStart,
}) => {
  const { t } = useTranslation();
  const { players } = lobby;
  const names = players.map((player) => player.name);
  /** As many players as before are the same ones; a new name can take the seat of "Player 1". */
  const changePlayers = (next: LobbyPlayerItem[]) => {
    const nextNames = next.map((player) => player.name);
    const isSame = next.length === players.length;
    const sides = isSame ? teams.rename(nextNames) : teams.replace(nextNames);
    decade.follow(sides, nextNames, isSame ? names : nextNames);
    lobby.setPlayers(next);
  };
  const songs = countFresh(deck);
  const needed = songsNeeded(teams.sides.length, rules);
  const emptyTeam = hasEmptyTeam(teams.sides);
  const best = bestTogether(deck.id);
  const tooFew = () =>
    rules.mode === 'versus'
      ? t(`games.tunetrace.timeline.${teams.teamCount ? 'too_few_teams' : 'too_few'}`, {
          count: songs,
          needed,
          target: rules.target,
        })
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
          <>
            <SettingToggleGroup
              title={t('games.tunetrace.timeline.target')}
              value={rules.target}
              options={TARGETS.map((value) => ({ value, label: String(value) }))}
              onChange={onTarget}
              description={t('games.tunetrace.timeline.target_hint')}
            />
            <Box sx={{ mt: 2 }}>
              <SettingSwitch
                checked={rules.startChips !== null}
                onChange={(isOn) => onStartChips(isOn ? DEFAULT_CHIPS : null)}
                label={t('games.tunetrace.chips.title')}
                description={t('games.tunetrace.chips.setting_hint')}
              />
            </Box>
            {rules.startChips !== null && (
              <SettingToggleGroup
                title={t('games.tunetrace.chips.at_start')}
                value={rules.startChips}
                options={START_CHIPS.map((value) => ({ value, label: String(value) }))}
                onChange={onStartChips}
              />
            )}
          </>
        )}
        <PaceSettings pace={pace} onPace={onPace} />
        {rules.mode === 'together' && best > 0 && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t('games.tunetrace.together.best', { count: best })}
          </Typography>
        )}
      </Card>
      <PlayerManagerCard
        players={players}
        onAddPlayer={(added) => {
          const result = addPlayerToLobby(players, added, { maxPlayers: MAX_TIMELINE_PLAYERS });
          changePlayers(result.players);
          return result.success;
        }}
        onRemovePlayer={(player, index) =>
          changePlayers(removePlayerFromLobby(players, index ?? player))
        }
        onRenamePlayer={(index, renamed) =>
          changePlayers(renamePlayerInLobby(players, index, renamed).players)
        }
        minPlayers={1}
        maxPlayers={MAX_TIMELINE_PLAYERS}
        description={t('games.tunetrace.timeline.players_hint', { max: MAX_TIMELINE_PLAYERS })}
      />
      {rules.mode === 'versus' && <TeamCard names={names} teams={teams} />}
      {players.length > 0 && (
        <DecadeCard names={names} decade={decade} inTeams={teams.sides.some((s) => s.members)} />
      )}
      <StartGameBar
        label={t('common.start')}
        disabled={!players.length || emptyTeam || songs < needed}
        hint={emptyTeam ? t('games.tunetrace.timeline.empty_team') : songs < needed && tooFew()}
        onClick={onStart}
      />
    </>
  );
};

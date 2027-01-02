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
import type { DeckMix } from '../hooks/useDeckMix';
import type { TimelineTeams } from '../hooks/useTimelineTeams';
import { DEFAULT_CHIPS, START_CHIPS } from '../logic/chips';
import type { Pace } from '../logic/pace';
import { hasEmptyTeam } from '../logic/teams';
import { countFresh, LIVES, MAX_TIMELINE_PLAYERS, songsNeeded } from '../logic/timeline';
import { TARGETS, type TimelineOptions } from '../logic/timelineOptions';
import { bestTogether } from '../logic/togetherBest';
import type { Deck, TimelineRules } from '../logic/types';
import { DecadeCard } from './DecadeCard';
import { DeckMixChoice } from './DeckMixChoice';
import { PaceSettings } from './PaceSettings';
import { TeamCard } from './TeamCard';

interface TimelineSetupProps {
  mix: DeckMix;
  /** Every playlist of this device. */
  decks: readonly Deck[];
  lobby: UseLobbyPlayersResult;
  teams: TimelineTeams;
  decade: DecadePlayers;
  rules: TimelineRules;
  pace: Pace;
  onChange: (
    patch: Partial<Pick<TimelineOptions, 'mode' | 'target' | 'startChips' | 'pace'>>,
  ) => void;
  onStart: () => void;
}

const MODES = ['versus', 'together'] as const;

export const TimelineSetup: React.FC<TimelineSetupProps> = ({
  mix,
  decks,
  lobby,
  teams,
  decade,
  rules,
  pace,
  onChange,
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
  const songs = countFresh(mix.deck);
  const needed = songsNeeded(teams.sides.length, rules);
  const emptyTeam = hasEmptyTeam(teams.sides);
  const best = bestTogether(mix.deck.id);
  const tooFew = () =>
    rules.mode === 'versus'
      ? t(`games.tunetrace.timeline.${teams.teamCount ? 'too_few_teams' : 'too_few'}`, {
          count: songs,
          needed,
          target: rules.target,
        })
      : t('games.tunetrace.together.too_few', { count: songs, needed });

  return (
    <>
      <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
        <Typography variant="h6" component="h2">
          {t('games.tunetrace.timeline.title')}
        </Typography>
        <DeckMixChoice mix={mix} decks={decks} songs={songs} />
        <SettingToggleGroup
          ariaLabel={t('games.tunetrace.timeline.mode')}
          value={rules.mode}
          options={MODES.map((value) => ({
            value,
            label: t(`games.tunetrace.timeline.mode_${value}`),
          }))}
          onChange={(mode) => onChange({ mode })}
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
              onChange={(target) => onChange({ target })}
              description={t('games.tunetrace.timeline.target_hint')}
            />
            <Box sx={{ mt: 2 }}>
              <SettingSwitch
                checked={rules.startChips !== null}
                onChange={(isOn) => onChange({ startChips: isOn ? DEFAULT_CHIPS : null })}
                label={t('games.tunetrace.chips.title')}
                description={t('games.tunetrace.chips.setting_hint')}
              />
            </Box>
            {rules.startChips !== null && (
              <SettingToggleGroup
                title={t('games.tunetrace.chips.at_start')}
                value={rules.startChips}
                options={START_CHIPS.map((value) => ({ value, label: String(value) }))}
                onChange={(startChips) => onChange({ startChips })}
              />
            )}
          </>
        )}
        <PaceSettings pace={pace} onPace={(next) => onChange({ pace: next })} />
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

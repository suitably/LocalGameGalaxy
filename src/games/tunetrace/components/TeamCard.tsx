/**
 * Whether the timeline game is played in teams, and who is in which [ID: GAME-TUNETRACE-TEAMS]
 */
import React from 'react';
import { Box, Card, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingToggleGroup } from '../../../components/settings/SettingControls';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';
import type { TimelineTeams } from '../hooks/useTimelineTeams';
import { TEAM_COUNTS } from '../logic/teams';

interface TeamCardProps {
  names: readonly string[];
  teams: TimelineTeams;
}

export const TeamCard: React.FC<TeamCardProps> = ({ names, teams }) => {
  const { t } = useTranslation();
  const { teamCount, sides } = teams;

  return (
    <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
      <Typography variant="h6" component="h2">
        {t('games.tunetrace.timeline.teams')}
      </Typography>
      <SettingToggleGroup
        ariaLabel={t('games.tunetrace.timeline.teams')}
        value={teamCount}
        options={TEAM_COUNTS.map((value) => ({
          value,
          label: value ? String(value) : t('games.tunetrace.timeline.no_teams'),
        }))}
        onChange={teams.setTeamCount}
        description={t('games.tunetrace.timeline.teams_hint')}
      />
      {teamCount > 0 && (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, mt: 2, p: 0, display: 'grid', gap: 1 }}>
          {names.map((name, index) => (
            <Box
              component="li"
              key={name}
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
              }}
            >
              <Typography sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{name}</Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={teams.teams[index]}
                onChange={(_, team: number | null) => team !== null && teams.move(index, team)}
                aria-label={t('games.tunetrace.timeline.team_of', { name })}
                sx={{ flexShrink: 0 }}
              >
                {sides.map((side, team) => (
                  <ToggleButton
                    key={side.id}
                    value={team}
                    aria-label={side.name}
                    sx={{ minWidth: 44 }}
                  >
                    {team + 1}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>
          ))}
        </Box>
      )}
    </Card>
  );
};

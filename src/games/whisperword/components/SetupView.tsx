/**
 * Lobby of Whisperword: players, difficulty, forgers and round length [ID: GAME-WHISPERWORD-SETUP]
 */
import React from 'react';
import {
  Box,
  Button,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import { useTranslation } from 'react-i18next';
import { PlayerManagerCard } from '../../../modules/player-management';
import type { Difficulty, WhisperwordSettings } from '../logic/types';
import { MAX_PLAYERS, MIN_PLAYERS, maxForgers } from '../logic/whisperword';
import { TIMER_CHOICES } from '../hooks/useWhisperwordState';

interface SetupViewProps {
  players: Array<{ name: string }>;
  settings: WhisperwordSettings;
  onAddPlayer: (name: string) => void;
  onRemovePlayer: (name: string, index?: number) => void;
  onChange: (patch: Partial<WhisperwordSettings>) => void;
  onStart: () => void;
}

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];

interface ChoiceProps<T extends string | number> {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean }>;
  onChange: (value: T) => void;
}

function Choice<T extends string | number>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <Box>
      <Typography variant="subtitle2" gutterBottom>
        {label}
      </Typography>
      <ToggleButtonGroup
        exclusive
        fullWidth
        size="small"
        value={value}
        aria-label={label}
        onChange={(_, next: T | null) => next !== null && onChange(next)}
      >
        {options.map((o) => (
          <ToggleButton key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
}

export const SetupView: React.FC<SetupViewProps> = ({
  players,
  settings,
  onAddPlayer,
  onRemovePlayer,
  onChange,
  onStart,
}) => {
  const { t } = useTranslation();
  const forgerLimit = maxForgers(players.length);

  return (
    <Box maxWidth="sm" mx="auto">
      <PlayerManagerCard
        players={players}
        onAddPlayer={onAddPlayer}
        onRemovePlayer={onRemovePlayer}
        minPlayers={MIN_PLAYERS}
        maxPlayers={MAX_PLAYERS}
        sx={{ mb: 3 }}
      />
      <Paper variant="outlined" sx={{ p: 3, mb: 3, borderRadius: 2 }}>
        <Stack spacing={2.5}>
          <Choice
            label={t('games.whisperword.setup.difficulty')}
            value={settings.difficulty}
            options={DIFFICULTIES.map((d) => ({
              value: d,
              label: t(`games.whisperword.setup.difficulty_${d}`),
            }))}
            onChange={(difficulty) => onChange({ difficulty })}
          />
          <Choice
            label={t('games.whisperword.setup.forgers')}
            value={settings.forgerCount}
            options={[1, 2].map((n) => ({
              value: n,
              label: String(n),
              disabled: n > forgerLimit,
            }))}
            onChange={(forgerCount) => onChange({ forgerCount })}
          />
          <Choice
            label={t('games.whisperword.setup.timer')}
            value={settings.timerSeconds}
            options={TIMER_CHOICES.map((s) => ({
              value: s,
              label: t('games.whisperword.setup.minutes', { count: s / 60 }),
            }))}
            onChange={(timerSeconds) => onChange({ timerSeconds })}
          />
        </Stack>
      </Paper>
      <Button
        variant="contained"
        size="large"
        fullWidth
        disabled={players.length < MIN_PLAYERS}
        onClick={onStart}
        startIcon={<PlayArrowIcon />}
        sx={{ py: 2, borderRadius: 2, mb: 4 }}
      >
        {t('common.start')}
      </Button>
    </Box>
  );
};

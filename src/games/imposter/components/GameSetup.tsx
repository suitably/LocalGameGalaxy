import React from 'react';
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  FormGroup,
  InputAdornment,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import RestoreIcon from '@mui/icons-material/RestoreRounded';
import { useTranslation } from 'react-i18next';
import type { DbCategory } from '../logic/types';
import { PlayerManagerCard } from '../../../modules/player-management';
import { useImposterSetupState, type ImposterStartOptions } from '../hooks/useImposterSetupState';
import { StartGameBar } from '../../../components/games/StartGameBar';

interface GameSetupProps {
  players: Array<{ name: string; isRemote?: boolean }>;
  /** Without these the roster is fixed (a party room) and no player editor is shown. */
  onAddPlayer?: (name: string) => void;
  onRemovePlayer?: (name: string, index?: number) => void;
  onRenamePlayer?: (index: number, name: string) => void;
  onStartGame: (setup: ImposterStartOptions) => void;
}

export const GameSetup: React.FC<GameSetupProps> = ({
  players,
  onAddPlayer,
  onRemovePlayer,
  onRenamePlayer,
  onStartGame,
}) => {
  const { t, i18n } = useTranslation();
  const setup = useImposterSetupState(players.length, onStartGame);
  const { settings, allCategories } = setup;
  const currentLang = i18n.language.startsWith('de') ? 'de' : 'en';

  return (
    <Box maxWidth="sm" mx="auto">
      {onAddPlayer && onRemovePlayer && onRenamePlayer && (
        <PlayerManagerCard
          players={players}
          onAddPlayer={onAddPlayer}
          onRemovePlayer={onRemovePlayer}
          onRenamePlayer={onRenamePlayer}
          minPlayers={3}
          maxPlayers={20}
          sx={{ mb: 4 }}
        />
      )}

      <Paper variant="outlined" sx={{ p: 4, mb: 4, borderRadius: 2 }}>
        <Typography variant="h6" fontWeight={700} gutterBottom>
          {t('games.imposter.setup.title')}
        </Typography>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <Box>
            <Typography variant="subtitle2" gutterBottom>
              {t('games.imposter.setup.select_category')}
            </Typography>
            <Box sx={{ mb: 1, display: 'flex', gap: 1, alignItems: 'center' }}>
              <Button size="small" onClick={setup.selectAllCategories}>
                {t('games.imposter.setup.select_all')}
              </Button>
              <Button size="small" onClick={setup.selectNoCategories}>
                {t('games.imposter.setup.select_none')}
              </Button>
            </Box>
            <FormGroup
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(9.5rem, 1fr))',
                gap: 1,
              }}
            >
              {allCategories.map((category: DbCategory) => (
                <FormControlLabel
                  key={category.id}
                  control={
                    <Checkbox
                      checked={settings.selectedCategoryIds.includes(category.id)}
                      onChange={() => setup.toggleCategory(category.id)}
                    />
                  }
                  label={category.name[currentLang] || category.name.en}
                />
              ))}
            </FormGroup>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <TextField
              label={t('games.imposter.setup.imposter_count')}
              type="number"
              value={settings.imposterCount}
              onChange={setup.changeImposterCount}
              inputProps={{ min: 1, max: Math.max(1, players.length - 1) }}
              helperText={
                settings.isManualImposterCount
                  ? undefined
                  : t('games.imposter.setup.imposter_count_auto')
              }
              sx={{ width: 180 }}
            />
            {settings.isManualImposterCount && (
              <Button size="small" startIcon={<RestoreIcon />} onClick={setup.resetImposterCount}>
                {t('games.imposter.setup.reset_to_default')}
              </Button>
            )}
          </Box>
          <Box>
            <Typography variant="subtitle2" gutterBottom>
              {t('games.imposter.setup.timer_length')}
            </Typography>
            <Box sx={{ display: 'flex', gap: 2 }}>
              <TextField
                label={t('games.imposter.setup.minutes')}
                type="number"
                value={settings.timerMinutes}
                onChange={(e) => setup.changeTimerMinutes(e.target.value)}
                InputProps={{ endAdornment: <InputAdornment position="end">m</InputAdornment> }}
              />
              <TextField
                label={t('games.imposter.setup.seconds')}
                type="number"
                value={settings.timerSeconds}
                onChange={(e) => setup.changeTimerSeconds(e.target.value)}
                InputProps={{ endAdornment: <InputAdornment position="end">s</InputAdornment> }}
              />
            </Box>
          </Box>
        </Box>
      </Paper>

      <StartGameBar
        label={t('common.start')}
        disabled={players.length < 3 || settings.selectedCategoryIds.length === 0}
        onClick={setup.start}
      />
    </Box>
  );
};

import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  FormControlLabel,
  Switch,
  Box,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useDartsGame } from '../useDartsGame';
import { useState } from 'react';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import {
  addPlayerToLobby,
  PlayerManagerCard,
  removePlayerFromLobby,
  renamePlayerInLobby,
  type LobbyPlayerItem,
} from '../../../modules/player-management';
import { lobbyFromDarts, playersFromLobby } from '../logic/dartsLobby';
import { setupChangeResetsProgress } from '../logic/settingsChange';

type DartsGameState = ReturnType<typeof useDartsGame>;

interface Props {
  open: boolean;
  onClose: () => void;
  state: DartsGameState;
}

export function DartsGameSetupDialog({ open, onClose, state }: Props) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(state.settings.mode);
  const [doubleOut, setDoubleOut] = useState(state.settings.doubleOut);
  const [lobby, setLobby] = useState<LobbyPlayerItem[]>(() => lobbyFromDarts(state.players));

  // Sync local state when dialog opens or the source settings/players change (adjusted during render)
  const [prevSource, setPrevSource] = useState({
    open,
    settings: state.settings,
    players: state.players,
  });
  if (
    prevSource.open !== open ||
    prevSource.settings !== state.settings ||
    prevSource.players !== state.players
  ) {
    setPrevSource({ open, settings: state.settings, players: state.players });
    if (open) {
      setMode(state.settings.mode);
      setDoubleOut(state.settings.doubleOut);
      setLobby(lobbyFromDarts(state.players));
    }
  }

  const [confirmOpen, setConfirmOpen] = useState(false);

  const applySetup = () => {
    state.updateSettings({ mode, doubleOut });
    state.updatePlayers(playersFromLobby(lobby, state.players));
    setConfirmOpen(false);
    onClose();
  };

  const handleSave = () => {
    const hasProgress = state.turns.length > 0 || state.currentTurnThrows.length > 0;
    const resets = setupChangeResetsProgress(
      { mode: state.settings.mode, playerIds: state.players.map((p) => p.id) },
      { mode, playerIds: playersFromLobby(lobby, state.players).map((p) => p.id) },
      hasProgress,
    );
    if (resets) setConfirmOpen(true);
    else applySetup();
  };

  const handleAddPlayer = (name: string) => {
    const result = addPlayerToLobby(lobby, name);
    setLobby(result.players);
    return result.success;
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t('games.darts.game_setup')}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, mt: 2 }}>
          <FormControl fullWidth>
            <InputLabel id="mode-select-label">{t('games.darts.mode')}</InputLabel>
            <Select
              labelId="mode-select-label"
              value={mode}
              label={t('games.darts.mode')}
              onChange={(e) =>
                setMode(e.target.value as ReturnType<typeof useDartsGame>['settings']['mode'])
              }
            >
              <MenuItem value="501">501</MenuItem>
              <MenuItem value="301">301</MenuItem>
              <MenuItem value="count_up">{t('games.darts.count_up')}</MenuItem>
            </Select>
          </FormControl>

          <FormControlLabel
            control={
              <Switch
                checked={doubleOut}
                onChange={(e) => setDoubleOut(e.target.checked)}
                disabled={mode === 'count_up'}
              />
            }
            label={t('games.darts.double_out')}
          />

          <PlayerManagerCard
            players={lobby}
            onAddPlayer={handleAddPlayer}
            onRemovePlayer={(name, index) =>
              setLobby((prev) => removePlayerFromLobby(prev, index ?? name))
            }
            onRenamePlayer={(index, name) =>
              setLobby((prev) => renamePlayerInLobby(prev, index, name).players)
            }
            minPlayers={1}
            description=""
            cardVariant="outlined"
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={handleSave} variant="contained" disabled={lobby.length === 0}>
          {t('common.save')}
        </Button>
      </DialogActions>
      <ConfirmDialog
        open={confirmOpen}
        title={t('games.darts.setup_reset_title')}
        message={t('games.darts.setup_reset_desc')}
        confirmText={t('games.darts.setup_reset_confirm')}
        confirmColor="error"
        onConfirm={applySetup}
        onCancel={() => setConfirmOpen(false)}
      />
    </Dialog>
  );
}

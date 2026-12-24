/**
 * Asks for another name of one player [ID: MOD-RENAME-PLAYER]
 *
 * Used by the player list and by score sheets whose names can be tapped during a game.
 */
import React, { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { renamePlayerInLobby } from './playerLogic';
import type { LobbyPlayerItem } from './types';

interface RenamePlayerDialogProps {
  /** All players of the list: a name another one has is refused. */
  players: LobbyPlayerItem[];
  /** The player to rename; null keeps the dialog closed. */
  index: number | null;
  onRename: (index: number, name: string) => void;
  onClose: () => void;
}

const RenameForm: React.FC<RenamePlayerDialogProps & { index: number }> = ({
  players,
  index,
  onRename,
  onClose,
}) => {
  const { t } = useTranslation();
  const current = players[index]?.name ?? '';
  const [name, setName] = useState(current);
  const { success, reason } = renamePlayerInLobby(players, index, name);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!success) return;
        if (name.trim() !== current) onRename(index, name.trim());
        onClose();
      }}
    >
      <DialogTitle>{t('lobby.renameTitle')}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          margin="dense"
          label={t('lobby.playerName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          // Selected, so typing replaces "Player 1" at once.
          onFocus={(e) => e.target.select()}
          error={reason === 'duplicate'}
          helperText={reason === 'duplicate' ? t('lobby.duplicatePlayer') : ' '}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} sx={{ minHeight: 44 }}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant="contained" disabled={!success} sx={{ minHeight: 44 }}>
          {t('common.save')}
        </Button>
      </DialogActions>
    </form>
  );
};

export const RenamePlayerDialog: React.FC<RenamePlayerDialogProps> = (props) => (
  <Dialog open={props.index !== null} onClose={props.onClose} fullWidth maxWidth="xs">
    {/* Mounted per opening, so the field starts with the current name each time. */}
    {props.index !== null && <RenameForm {...props} index={props.index} />}
  </Dialog>
);

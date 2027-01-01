/**
 * Who plays on this device: names for a pass-and-play game [ID: MOD-PASS-AND-PLAY-PLAYERS]
 *
 * Other names alone keep the running game. Adding or removing a player starts a new one, so the
 * button says so.
 */
import React, { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { dialogName } from '../../lib/a11y';
import {
  addPlayerToLobby,
  PlayerManagerCard,
  removePlayerFromLobby,
  renamePlayerInLobby,
  type LobbyPlayerItem,
} from '../player-management';

interface LocalPlayersDialogProps {
  open: boolean;
  names: string[];
  maxPlayers?: number;
  /**
   * Somebody was added or removed: these players start over. `before` holds the name each of them
   * had in `names`, undefined for a new player.
   */
  onApply: (names: string[], before: (string | undefined)[]) => void;
  /** The same players in the same order, maybe with other names. */
  onRename: (names: string[]) => void;
  onClose: () => void;
}

const LocalPlayersForm: React.FC<Omit<LocalPlayersDialogProps, 'open'>> = ({
  names,
  maxPlayers,
  onApply,
  onRename,
  onClose,
}) => {
  const { t } = useTranslation();
  const [players, setPlayers] = useState<LobbyPlayerItem[]>(() =>
    names.map((name, index) => ({ name, id: String(index) })),
  );
  const samePlayers =
    players.length === names.length && players.every((p, index) => p.id === String(index));
  const save = () => {
    const now = players.map((p) => p.name);
    if (samePlayers) onRename(now);
    else
      onApply(
        now,
        players.map((p) => (p.id === undefined ? undefined : names[Number(p.id)])),
      );
  };
  return (
    <>
      <DialogContent sx={{ p: 1 }}>
        <PlayerManagerCard
          players={players}
          minPlayers={1}
          maxPlayers={maxPlayers}
          cardVariant="outlined"
          title={t('common.passAndPlay.playersTitle')}
          description={t('common.passAndPlay.playersHint')}
          onAddPlayer={(name) => {
            const result = addPlayerToLobby(players, name, { maxPlayers });
            if (result.success) setPlayers(result.players);
            return result.success;
          }}
          onRemovePlayer={(name, index) =>
            setPlayers((prev) => removePlayerFromLobby(prev, index ?? name))
          }
          onRenamePlayer={(index, name) =>
            setPlayers((prev) => renamePlayerInLobby(prev, index, name).players)
          }
        />
      </DialogContent>
      <DialogActions sx={{ px: 2, pb: 2 }}>
        <Button onClick={onClose} sx={{ minHeight: 44 }}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={players.length === 0}
          onClick={save}
          sx={{ minHeight: 44, fontWeight: 800 }}
        >
          {t(samePlayers ? 'common.save' : 'common.passAndPlay.playersApply')}
        </Button>
      </DialogActions>
    </>
  );
};

export const LocalPlayersDialog: React.FC<LocalPlayersDialogProps> = ({ open, ...props }) => {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={props.onClose}
      fullWidth
      maxWidth="xs"
      slotProps={{ paper: dialogName(t('common.passAndPlay.playersTitle')) }}
    >
      {/* Mounted per opening, so the form starts from the current names each time. */}
      {open && <LocalPlayersForm {...props} />}
    </Dialog>
  );
};

/**
 * Asks which player or team it is about; one tap answers [ID: GAME-TUNETRACE-PLAYER-CHOICE]
 */
import React from 'react';
import {
  Dialog,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';
import { pieceColorForSlot } from '../../../lib/themeTokens';
import { badgeOf } from '../logic/teams';
import type { ChipTable, TimelinePlayer } from '../logic/types';

interface PlayerChoiceDialogProps {
  title: string;
  /** All players, in turn order: the place in it gives the colour. */
  players: readonly TimelinePlayer[];
  held: ChipTable['held'];
  /** Marked, and first for the keyboard. */
  preselectedId?: string;
  /** Not offered. */
  withoutId?: string;
  /** Who has no chip cannot be chosen. */
  needsChip?: boolean;
  onChoose: (playerId: string) => void;
  onClose: () => void;
}

export const PlayerChoiceDialog: React.FC<PlayerChoiceDialogProps> = ({
  title,
  players,
  held,
  preselectedId,
  withoutId,
  needsChip,
  onChoose,
  onClose,
}) => {
  const { t } = useTranslation();
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitleBar title={title} onClose={onClose} />
      <List sx={{ pt: 0 }}>
        {players.map(
          ({ id, name, members }, index) =>
            id !== withoutId && (
              <ListItem key={id} disablePadding>
                <ListItemButton
                  autoFocus={id === preselectedId}
                  selected={id === preselectedId}
                  disabled={needsChip && !held[id]}
                  onClick={() => onChoose(id)}
                >
                  <ListItemAvatar>
                    <PlayerAvatar
                      name={badgeOf({ id, name, members }, index)}
                      color={pieceColorForSlot(index)}
                    />
                  </ListItemAvatar>
                  <ListItemText
                    primary={name}
                    secondary={t('games.tunetrace.chips.count', { count: held[id] ?? 0 })}
                    sx={{ overflowWrap: 'anywhere' }}
                  />
                </ListItemButton>
              </ListItem>
            ),
        )}
      </List>
    </Dialog>
  );
};

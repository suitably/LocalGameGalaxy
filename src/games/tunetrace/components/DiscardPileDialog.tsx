/**
 * The songs nobody placed right; the player on turn can take one [ID: GAME-TUNETRACE-DISCARD-PILE]
 */
import React, { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import type { DatedSong } from '../logic/types';
import { ChipCounter } from './ChipCounter';

interface DiscardPileDialogProps {
  songs: readonly DatedSong[];
  /** The player on turn, who pays with the minus button. */
  name: string;
  chips: number;
  onChips: (by: number) => void;
  onTake: (song: DatedSong) => void;
  onClose: () => void;
}

export const DiscardPileDialog: React.FC<DiscardPileDialogProps> = ({
  songs,
  name,
  chips,
  onChips,
  onTake,
  onClose,
}) => {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<DatedSong | null>(null);
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitleBar title={t('games.tunetrace.chips.pile')} onClose={onClose} />
      <DialogContent dividers sx={{ p: 0 }}>
        <List disablePadding>
          {songs.map((song) => (
            <ListItem key={song.youtubeId} disablePadding>
              <ListItemButton
                selected={chosen === song}
                aria-pressed={chosen === song}
                onClick={() => setChosen(song)}
              >
                <ListItemText
                  primary={`${song.year} · ${song.title}`}
                  secondary={song.artist}
                  sx={{ overflowWrap: 'anywhere' }}
                />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      </DialogContent>
      <Box sx={{ px: 2, pt: 1.5 }}>
        <Typography variant="body2" color="text.secondary">
          {t('games.tunetrace.chips.pile_hint')}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {t('games.tunetrace.chips.of', { name })}
          </Typography>
          <ChipCounter name={name} count={chips} onChange={onChips} />
        </Box>
      </Box>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
        <Button variant="contained" disabled={!chosen} onClick={() => chosen && onTake(chosen)}>
          {t('games.tunetrace.chips.take_song')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

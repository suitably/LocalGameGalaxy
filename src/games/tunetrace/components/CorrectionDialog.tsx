/**
 * Corrects a song on this device and offers to report it to the deck collection
 * [ID: GAME-TUNETRACE-CORRECT]
 */
import React, { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { useNotify } from '../../../hooks/notifyContextCore';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import { useSongForm } from '../hooks/useSongForm';
import { changedFields, listedSong } from '../logic/corrections';
import type { Deck, Song } from '../logic/types';
import { CorrectionReport } from './CorrectionReport';
import { SongFields } from './SongFields';

interface CorrectionDialogProps {
  song: Song;
  decks: readonly Deck[];
  /** Saves the song as it should be; `null` goes back to what the list says. */
  onSave: (song: Song | null) => Promise<void>;
  onClose: () => void;
}

/** Render it only while open. */
export const CorrectionDialog: React.FC<CorrectionDialogProps> = ({
  song,
  decks,
  onSave,
  onClose,
}) => {
  const { t } = useTranslation();
  const notify = useNotify();
  const isPhone = useIsPhone();
  const form = useSongForm(song);
  const { edited, isWrongYear } = form;
  const [saved, setSaved] = useState<Song | null>(null);

  const canSave =
    changedFields(edited, song).length > 0 &&
    !isWrongYear &&
    (!song.added || form.hasListYear) &&
    edited.title !== '' &&
    edited.artist !== '';

  const store = async (next: Song | null) => {
    try {
      await onSave(next);
      // An added card is in no list that could be corrected; it is submitted as a new one.
      if (next && !song.added) return setSaved({ ...next, original: listedSong(song) });
      if (next) notify(t('games.tunetrace.correct.saved'), 'success');
      onClose();
    } catch {
      notify(t('games.tunetrace.correct.save_failed'), 'error');
    }
  };

  if (saved) {
    return (
      <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
        <DialogTitleBar title={t('games.tunetrace.correct.title')} onClose={onClose} />
        <CorrectionReport song={saved} decks={decks} onClose={onClose} />
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth fullScreen={isPhone}>
      <DialogTitleBar title={t('games.tunetrace.correct.title')} onClose={onClose} />
      <DialogContent dividers>
        <Stack spacing={2}>
          <SongFields form={form} />
          {song.original && (
            <Button color="error" onClick={() => void store(null)}>
              {t('games.tunetrace.correct.reset')}
            </Button>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button
          variant="contained"
          size="large"
          fullWidth
          disabled={!canSave}
          // Back to what the list says is no correction, and there is nothing to report.
          onClick={() => void store(changedFields(edited, listedSong(song)).length ? edited : null)}
        >
          {t('games.tunetrace.correct.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

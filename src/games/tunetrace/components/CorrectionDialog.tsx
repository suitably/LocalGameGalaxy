/**
 * Corrects a song on this device and offers to report it to the deck collection
 * [ID: GAME-TUNETRACE-CORRECT]
 */
import React, { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, Stack, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { useNotify } from '../../../hooks/notifyContextCore';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import { changedFields, listedSong } from '../logic/corrections';
import type { Deck, Song } from '../logic/types';
import { CorrectionReport } from './CorrectionReport';
import { VideoPicker } from './VideoPicker';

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
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [year, setYear] = useState(song.year ?? '');
  const [videoId, setVideoId] = useState(song.youtubeId);
  const [saved, setSaved] = useState<Song | null>(null);

  const isWrongYear = !/^(\d{4})?$/.test(year.trim());
  const edited: Song = {
    ...song,
    title: title.trim(),
    artist: artist.trim(),
    year: year.trim() || undefined,
    youtubeId: videoId,
  };
  const canSave =
    changedFields(edited, song).length > 0 &&
    !isWrongYear &&
    edited.title !== '' &&
    edited.artist !== '';

  const store = async (next: Song | null) => {
    try {
      await onSave(next);
      if (next) setSaved({ ...next, original: listedSong(song) });
      else onClose();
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
          <TextField
            label={t('games.tunetrace.correct.song_title')}
            value={title}
            onChange={({ target }) => setTitle(target.value)}
          />
          <TextField
            label={t('games.tunetrace.correct.artist')}
            value={artist}
            onChange={({ target }) => setArtist(target.value)}
          />
          <TextField
            label={t('games.tunetrace.correct.year')}
            value={year}
            error={isWrongYear}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4 } }}
            onChange={({ target }) => setYear(target.value)}
          />
          <VideoPicker
            song={edited}
            current={song.youtubeId}
            videoId={videoId}
            onChange={setVideoId}
          />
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

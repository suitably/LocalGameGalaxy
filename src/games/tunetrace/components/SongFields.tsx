/**
 * Title, artist, year and video of a song, to be typed [ID: GAME-TUNETRACE-SONG-FIELDS]
 */
import React from 'react';
import { TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { SongForm } from '../hooks/useSongForm';
import { VideoPicker } from './VideoPicker';

interface SongFieldsProps {
  form: SongForm;
  /** Typing starts right away. */
  autoFocus?: boolean;
}

export const SongFields: React.FC<SongFieldsProps> = ({ form, autoFocus }) => {
  const { t } = useTranslation();
  const { fields, edited, current, isWrongYear } = form;
  return (
    <>
      <TextField
        autoFocus={autoFocus}
        label={t('games.tunetrace.correct.song_title')}
        value={fields.title}
        onChange={({ target }) => fields.setTitle(target.value)}
      />
      <TextField
        label={t('games.tunetrace.correct.artist')}
        value={fields.artist}
        onChange={({ target }) => fields.setArtist(target.value)}
      />
      <TextField
        label={t('games.tunetrace.correct.year')}
        value={fields.year}
        error={isWrongYear}
        slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4 } }}
        onChange={({ target }) => fields.setYear(target.value)}
      />
      <VideoPicker
        song={edited}
        current={current}
        videoId={fields.videoId}
        onChange={fields.setVideoId}
      />
    </>
  );
};

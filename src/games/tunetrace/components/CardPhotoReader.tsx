/**
 * Fills in title, artist and year from a photo of the card [ID: GAME-TUNETRACE-CARD-PHOTO-READER]
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Typography } from '@mui/material';
import { Capacitor } from '@capacitor/core';
import PhotoCameraIcon from '@mui/icons-material/PhotoCameraRounded';
import SwapVertIcon from '@mui/icons-material/SwapVertRounded';
import { useTranslation } from 'react-i18next';
import type { SongForm } from '../hooks/useSongForm';

type State = 'idle' | 'reading' | 'check' | 'nothing' | 'failed';

export const CardPhotoReader: React.FC<{ fields: SongForm['fields'] }> = ({ fields }) => {
  const { t } = useTranslation();
  const [state, setState] = useState<State>('idle');
  const input = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController>(null);
  useEffect(() => () => running.current?.abort(), []);

  const read = async (photo: File) => {
    const { signal } = (running.current = new AbortController());
    setState('reading');
    try {
      const { readCardPhoto } = await import('../cardPhoto');
      const { title, artist, year } = await readCardPhoto(photo, signal);
      if (signal.aborted) return;
      // What was not found stays as it is.
      if (title) fields.setTitle(title);
      if (artist) fields.setArtist(artist);
      if (year) fields.setYear(year);
      setState(title || artist || year ? 'check' : 'nothing');
    } catch {
      if (!signal.aborted) setState('failed');
    }
  };

  const swap = () => {
    fields.setTitle(fields.artist);
    fields.setArtist(fields.title);
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={({ target }) => {
          const photo = target.files?.[0];
          // The same file can be chosen again.
          target.value = '';
          if (photo) void read(photo);
        }}
      />
      <Button
        variant="outlined"
        startIcon={<PhotoCameraIcon />}
        loading={state === 'reading'}
        loadingPosition="start"
        onClick={() => input.current?.click()}
      >
        {t(`games.tunetrace.photo.${state === 'reading' ? 'reading' : 'button'}`)}
      </Button>
      {state === 'check' ? (
        <>
          <Alert severity="info">{t('games.tunetrace.photo.check')}</Alert>
          <Button startIcon={<SwapVertIcon />} onClick={swap}>
            {t('games.tunetrace.photo.swap')}
          </Button>
        </>
      ) : state === 'nothing' || state === 'failed' ? (
        <Alert severity="warning">{t(`games.tunetrace.photo.${state}`)}</Alert>
      ) : (
        <Typography variant="body2" color="text.secondary">
          {t('games.tunetrace.photo.hint')}
          {/* The Android app brings the files along. */}
          {!Capacitor.isNativePlatform() && ` ${t('games.tunetrace.photo.download')}`}
        </Typography>
      )}
    </>
  );
};

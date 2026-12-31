/**
 * Finds a video for a song: a search in the app, or YouTube's page and a pasted link
 * [ID: GAME-TUNETRACE-VIDEO-PICKER]
 */
import React, { useState } from 'react';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNewRounded';
import SearchIcon from '@mui/icons-material/SearchRounded';
import { useTranslation } from 'react-i18next';
import type { YouTubeResult } from '../../../lib/companion/songDownloadApi';
import { getYouTubeVideoId, VideoList } from '../../../modules/youtube';
import { useSongPlayer } from '../hooks/useSongPlayer';
import { searchText, youtubeSearchUrl } from '../logic/alternatives';
import type { Song } from '../logic/types';
import { canSearchVideos, searchVideos } from '../logic/youtubeSearch';

const Preview: React.FC<{ videoId: string }> = ({ videoId }) => {
  const { t } = useTranslation();
  const { containerRef, status } = useSongPlayer(videoId);
  return (
    <>
      <Box
        ref={containerRef}
        sx={{ aspectRatio: '16 / 9', '& iframe': { width: '100%', height: '100%', border: 0 } }}
      />
      {(status === 'unavailable' || status === 'offline') && (
        <Alert severity="warning">{t(`games.tunetrace.correct.${status}`)}</Alert>
      )}
    </>
  );
};

interface VideoPickerProps {
  /** Searched for by title and artist. */
  song: Song;
  /** The video the song has now, or an empty text; only another one is played. */
  current: string;
  videoId: string;
  onChange: (videoId: string) => void;
}

export const VideoPicker: React.FC<VideoPickerProps> = ({ song, current, videoId, onChange }) => {
  const { t } = useTranslation();
  const [link, setLink] = useState('');
  const [found, setFound] = useState<YouTubeResult[] | null>(null);
  const [state, setState] = useState<'idle' | 'searching' | 'failed'>('idle');
  const searchesHere = canSearchVideos();
  const hints = current ? 'games.tunetrace.correct' : 'games.tunetrace.add';
  /** Nothing typed yet that could be searched for. */
  const isUnnamed = !searchText(song);
  const isWrongLink = link.trim() !== '' && !getYouTubeVideoId(link);

  const search = async () => {
    setState('searching');
    try {
      setFound(await searchVideos(searchText(song)));
      setState('idle');
    } catch {
      setState('failed');
    }
  };

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        {t(searchesHere ? `${hints}.hint_search` : `${hints}.hint`)}
      </Typography>
      {searchesHere && (
        <Button
          variant="outlined"
          startIcon={<SearchIcon />}
          disabled={isUnnamed}
          loading={state === 'searching'}
          loadingPosition="start"
          onClick={() => void search()}
        >
          {t('games.tunetrace.correct.search')}
        </Button>
      )}
      {state === 'failed' && (
        <Alert severity="error">{t('games.tunetrace.correct.search_failed')}</Alert>
      )}
      {found?.length === 0 && (
        <Alert severity="info">{t('games.tunetrace.correct.nothing_found')}</Alert>
      )}
      {found && (
        <VideoList
          videos={found}
          isSelected={({ id }) => id === videoId}
          onSelect={({ id }) => {
            setLink('');
            onChange(id);
          }}
        />
      )}
      <Button
        variant={searchesHere ? 'text' : 'outlined'}
        startIcon={<OpenInNewIcon />}
        disabled={isUnnamed}
        href={youtubeSearchUrl(song)}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t('games.tunetrace.correct.open_youtube')}
      </Button>
      <TextField
        fullWidth
        type="url"
        label={t('games.tunetrace.correct.link')}
        value={link}
        error={isWrongLink}
        helperText={isWrongLink ? t('games.tunetrace.correct.link_wrong') : undefined}
        onChange={({ target }) => {
          setLink(target.value);
          onChange(getYouTubeVideoId(target.value) ?? current);
        }}
      />
      {videoId !== current && <Preview key={videoId} videoId={videoId} />}
    </Stack>
  );
};

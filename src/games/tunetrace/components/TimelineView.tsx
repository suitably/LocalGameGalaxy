/**
 * The songs of one player or team in year order, with a button for every gap while they place a song
 * [ID: GAME-TUNETRACE-TIMELINE]
 */
import React, { Fragment } from 'react';
import { Box, Button, Paper, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckRounded';
import { useTranslation } from 'react-i18next';
import { useGapLabel } from '../hooks/useGapLabel';
import type { GapMark } from '../logic/gapMarks';
import type { DatedSong } from '../logic/types';
import { MarkedGap } from './MarkedGap';

interface TimelineViewProps {
  songs: readonly DatedSong[];
  /** The chosen gap: how many songs are left of it. */
  gap?: number | null;
  /** Without it the timeline is only shown. */
  onGap?: (gap: number) => void;
  /** Gaps that are taken, with whose chip or choice it is; they cannot be chosen. */
  marks?: ReadonlyMap<number, GapMark>;
  /** YouTube id of the song that was just placed. */
  newest?: string | null;
}

export const TimelineView: React.FC<TimelineViewProps> = ({ songs, gap, onGap, marks, newest }) => {
  const { t } = useTranslation();
  const gapLabel = useGapLabel(songs);

  const gapItem = (index: number) => {
    const mark = marks?.get(index);
    if (mark) return <MarkedGap {...mark} label={gapLabel(index)} />;
    return (
      onGap && (
        <li>
          <Button
            fullWidth
            variant={gap === index ? 'contained' : 'outlined'}
            aria-pressed={gap === index}
            startIcon={gap === index ? <CheckIcon /> : undefined}
            onClick={() => onGap(index)}
            sx={{ minHeight: 44, ...(gap !== index && { borderStyle: 'dashed' }) }}
          >
            {gapLabel(index)}
          </Button>
        </li>
      )
    );
  };

  return (
    <Box
      component="ol"
      aria-label={t('games.tunetrace.timeline.title')}
      sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }}
    >
      {gapItem(0)}
      {songs.map((song, index) => (
        <Fragment key={`${song.youtubeId}-${index}`}>
          <Paper
            component="li"
            variant="outlined"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              px: 1.5,
              py: 1,
              ...(newest === song.youtubeId && { borderColor: 'success.main', borderWidth: 2 }),
            }}
          >
            <Typography variant="h6" component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {song.year}
            </Typography>
            <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {song.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {song.artist}
              </Typography>
            </Box>
          </Paper>
          {gapItem(index + 1)}
        </Fragment>
      ))}
    </Box>
  );
};

/**
 * What will be submitted, for the user to check [ID: GAME-TUNETRACE-CHANGE-SUMMARY]
 */
import React from 'react';
import { Box, List, ListItem, ListItemText, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { otherDecks } from '../logic/changes';
import { correctedCells, songOfCorrection } from '../logic/corrections';
import type { Correction, Deck, DeckChanges, Song } from '../logic/types';

interface Line {
  key: string;
  text: string;
  details?: string;
}

const Group: React.FC<{ title: string; lines: readonly Line[] }> = ({ title, lines }) =>
  lines.length > 0 && (
    <Box>
      <Typography variant="subtitle2" component="h3">
        {title}
      </Typography>
      <List dense disablePadding>
        {lines.map(({ key, text, details }) => (
          <ListItem key={key} disableGutters>
            <ListItemText
              sx={{ my: 0, overflowWrap: 'anywhere' }}
              primary={text}
              secondary={details}
            />
          </ListItem>
        ))}
      </List>
    </Box>
  );

const nameOf = ({ title, artist }: Pick<Song, 'title' | 'artist'>) => `${title} – ${artist}`;
const cardLine = ({ number, song }: { number: string; song: Pick<Song, 'title' | 'artist'> }) => ({
  key: number,
  text: `${Number(number)} · ${nameOf(song)}`,
});

export const ChangeSummary: React.FC<{ changes: DeckChanges; decks: readonly Deck[] }> = ({
  changes,
  decks,
}) => {
  const { t } = useTranslation();
  const { corrections, cards, removals } = changes;
  const labels: Record<string, string> = {
    Title: t('games.tunetrace.correct.song_title'),
    Artist: t('games.tunetrace.correct.artist'),
    Year: t('games.tunetrace.correct.year'),
  };
  const correctionLine = (correction: Correction): Line => ({
    key: correction.id,
    text: nameOf(correction.listed),
    details: correctedCells(songOfCorrection(correction))
      .map(([column, old, now]) =>
        // The addresses say nothing to a person.
        column in labels
          ? `${labels[column]}: ${old || '–'} → ${now || '–'}`
          : t('games.tunetrace.submit.other_video'),
      )
      .join(', '),
  });
  const others = otherDecks(changes, decks);

  return (
    <>
      <Group
        title={t('games.tunetrace.submit.corrected', { count: corrections.length })}
        lines={corrections.map(correctionLine)}
      />
      {others.length > 0 && (
        <Typography variant="body2" color="text.secondary">
          {t('games.tunetrace.submit.other_decks', { decks: others.join(', ') })}
        </Typography>
      )}
      <Group
        title={t('games.tunetrace.added.cards', { count: cards.length })}
        lines={cards.map(cardLine)}
      />
      <Group
        title={t('games.tunetrace.submit.removed', { count: removals.length })}
        lines={removals.map(cardLine)}
      />
    </>
  );
};

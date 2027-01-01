/**
 * The playlists of a game with timelines, and the way to tick others [ID: GAME-TUNETRACE-DECK-MIX-CHOICE]
 */
import React, { useState } from 'react';
import { Button, Typography } from '@mui/material';
import QueueMusicIcon from '@mui/icons-material/QueueMusicRounded';
import { useTranslation } from 'react-i18next';
import type { DeckMix } from '../hooks/useDeckMix';
import { useDeckName } from '../hooks/useDeckName';
import type { Deck } from '../logic/types';
import { DeckMixDialog } from './DeckMixDialog';

/** So many playlists are named; of more, only the number is said. */
const MAX_NAMED = 3;

interface DeckMixChoiceProps {
  mix: DeckMix;
  /** Every playlist of this device. */
  decks: readonly Deck[];
  /** Songs with a year in the chosen playlists. */
  songs: number;
}

export const DeckMixChoice: React.FC<DeckMixChoiceProps> = ({ mix, decks, songs }) => {
  const { t, i18n } = useTranslation();
  const nameOf = useDeckName();
  const [isOpen, setOpen] = useState(false);
  const { chosen, choose } = mix;
  const offered = decks.filter(({ cards }) => Object.keys(cards).length);
  const name =
    chosen.length > MAX_NAMED
      ? t('games.tunetrace.mix.playlists', { count: chosen.length })
      : new Intl.ListFormat(i18n.language).format(chosen.map(nameOf));

  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
        {t('games.tunetrace.timeline.deck', { name, count: songs })}
      </Typography>
      {offered.length > 1 && (
        <Button
          variant="outlined"
          fullWidth
          startIcon={<QueueMusicIcon />}
          sx={{ mt: 1, mb: 2 }}
          onClick={() => setOpen(true)}
        >
          {t('games.tunetrace.mix.title')}
        </Button>
      )}
      {isOpen && (
        <DeckMixDialog
          decks={offered}
          chosen={chosen}
          onChoose={(ids) => {
            choose(ids);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

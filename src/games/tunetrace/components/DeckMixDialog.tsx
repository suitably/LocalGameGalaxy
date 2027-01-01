/**
 * Playlists of this device to tick for one game with timelines [ID: GAME-TUNETRACE-DECK-MIX-DIALOG]
 */
import React, { useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  FormControlLabel,
  FormGroup,
  Stack,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import { useDeckName } from '../hooks/useDeckName';
import { toggleDecks } from '../logic/deckChoice';
import { mixDecks } from '../logic/deckMix';
import { countFresh } from '../logic/timeline';
import type { Deck } from '../logic/types';
import { TickAllBox } from './TickAllBox';

interface DeckMixDialogProps {
  decks: readonly Deck[];
  /** Ticked when the dialog opens. */
  chosen: readonly Deck[];
  onChoose: (ids: ReadonlySet<string>) => void;
  onClose: () => void;
}

/** Render it only while open, so that it starts with what is chosen now. */
export const DeckMixDialog: React.FC<DeckMixDialogProps> = ({
  decks,
  chosen,
  onChoose,
  onClose,
}) => {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  const nameOf = useDeckName();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set(chosen.map(({ id }) => id)),
  );
  const tickedDecks = useMemo(() => decks.filter(({ id }) => ticked.has(id)), [decks, ticked]);
  const songs = useMemo(() => countFresh(mixDecks(tickedDecks)), [tickedDecks]);

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth fullScreen={isPhone}>
      <DialogTitleBar title={t('games.tunetrace.mix.title')} onClose={onClose} />
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('games.tunetrace.mix.hint')}
        </Typography>
        <FormGroup>
          <TickAllBox
            label={t('games.tunetrace.load.all')}
            ids={decks.map(({ id }) => id)}
            chosen={ticked}
            onChange={setTicked}
          />
          {decks.map((deck) => (
            <FormControlLabel
              key={deck.id}
              sx={{ overflowWrap: 'anywhere' }}
              control={
                <Checkbox
                  checked={ticked.has(deck.id)}
                  onChange={(_, on) => setTicked(toggleDecks(ticked, [deck.id], on))}
                />
              }
              label={
                <>
                  {nameOf(deck)}
                  <Typography variant="body2" color="text.secondary">
                    {t('games.tunetrace.mix.songs', { count: countFresh(deck) })}
                  </Typography>
                </>
              }
            />
          ))}
        </FormGroup>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        {/* One child: the theme stacks several upside down on a phone. */}
        <Stack spacing={1} sx={{ width: '100%', textAlign: 'center' }}>
          <Typography variant="body2" role="status">
            {tickedDecks.length
              ? t('games.tunetrace.mix.total', { count: songs })
              : t('games.tunetrace.mix.none')}
          </Typography>
          <Button
            variant="contained"
            size="large"
            fullWidth
            disabled={!tickedDecks.length}
            onClick={() => onChoose(ticked)}
          >
            {t('games.tunetrace.mix.use', { count: tickedDecks.length })}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
};

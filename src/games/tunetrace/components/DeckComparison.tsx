/**
 * Finds the changes in a deck that came from a file, so that they can be submitted
 * [ID: GAME-TUNETRACE-DECK-COMPARISON]
 */
import React, { useState } from 'react';
import { Button, Card, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';
import { compareDeck } from '../logic/restore';
import type { Deck } from '../logic/types';

export const DeckComparison: React.FC<{ deck: Deck }> = ({ deck }) => {
  const { t } = useTranslation();
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  /** Null until it turns out that the collection does not have the deck and nothing names it. */
  const [name, setName] = useState<string | null>(null);

  const compare = async () => {
    setBusy(true);
    try {
      const count = await compareDeck(deck, name?.trim());
      if (count === null) setName('');
      else if (count) notify(t('games.tunetrace.compare.found', { count }), 'success');
      else notify(t('games.tunetrace.compare.none'), 'info');
    } catch {
      notify(t('games.tunetrace.compare.failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
      <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">
          {t('games.tunetrace.compare.hint')} {t('games.tunetrace.load.privacy')}
        </Typography>
        {name !== null && (
          <TextField
            label={t('games.tunetrace.add.edition')}
            helperText={t('games.tunetrace.compare.name_hint')}
            value={name}
            onChange={({ target }) => setName(target.value)}
          />
        )}
        <Button
          variant="outlined"
          fullWidth
          loading={busy}
          disabled={name !== null && !name.trim()}
          onClick={() => void compare()}
        >
          {t('games.tunetrace.compare.button')}
        </Button>
      </Stack>
    </Card>
  );
};

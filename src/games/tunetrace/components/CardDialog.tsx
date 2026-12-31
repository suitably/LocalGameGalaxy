/**
 * The form for one card of the deck editor [ID: GAME-TUNETRACE-CARD-FORM]
 */
import React, { useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Stack,
  TextField,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { useNotify } from '../../../hooks/notifyContextCore';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import type { CardTarget, DeckEditor } from '../hooks/useDeckEditor';
import { useSongForm } from '../hooks/useSongForm';
import { cardNumber } from '../logic/cards';
import { changedFields } from '../logic/corrections';
import type { DeckRow } from '../logic/deckRows';
import type { Song } from '../logic/types';
import { CardPhotoReader } from './CardPhotoReader';
import { SongFields } from './SongFields';

interface CardDialogProps extends Pick<DeckEditor, 'turn' | 'hasNext' | 'isTaken' | 'save'> {
  target: CardTarget;
  onUndo: (row: DeckRow) => void;
  onRemove: (row: DeckRow) => void;
  onClose: () => void;
}

const NO_SONG: Song = { title: '', artist: '', youtubeId: '' };

function startOf(target: CardTarget): { number: string; song: Song; row?: DeckRow } {
  switch (target.type) {
    case 'edit':
      return { number: target.row.number, song: target.row.song, row: target.row };
    case 'scanned':
      return { number: target.card.number, song: target.song ?? NO_SONG };
    case 'new':
      return { number: target.number, song: NO_SONG };
  }
}

const CardForm: React.FC<CardDialogProps> = ({
  target,
  hasNext,
  isTaken,
  save,
  onUndo,
  onRemove,
  onClose,
}) => {
  const { t } = useTranslation();
  const notify = useNotify();
  const start = startOf(target);
  const { row } = start;
  const form = useSongForm(start.song);
  const { edited } = form;
  const [digits, setDigits] = useState(String(Number(start.number)));
  const [saving, setSaving] = useState<'close' | 'next' | null>(null);

  const number = cardNumber(digits.trim());
  const isNumber = /^\d{1,5}$/.test(digits.trim());
  const isUsed = target.type === 'new' && isNumber && isTaken(number);
  const isListed = Boolean(row && !row.song.added && row.song.youtubeId);
  const isComplete =
    Boolean(edited.title && edited.artist && edited.youtubeId) &&
    (isListed ? !form.isWrongYear : form.hasListYear);
  // Looking through the cards of a deck does not need a change on each of them.
  const isUntouched = row !== undefined && !changedFields(edited, row.song).length;
  const canSave = isNumber && !isUsed && (isComplete || isUntouched);

  const submit = async (then: 'close' | 'next') => {
    setSaving(then);
    try {
      await save(number, edited, then === 'next');
    } catch {
      notify(t('games.tunetrace.add.failed'), 'error');
      setSaving(null);
    }
  };

  const title =
    target.type === 'new'
      ? t('games.tunetrace.edit.add')
      : t('games.tunetrace.edit.card', { number: Number(start.number) });

  return (
    <>
      <DialogTitleBar title={title} onClose={onClose} />
      <DialogContent dividers>
        <Stack spacing={2}>
          {row?.problems.includes('unplayable') && (
            <Alert severity="warning">{t('games.tunetrace.edit.unplayable')}</Alert>
          )}
          {target.type === 'new' && (
            <TextField
              label={t('games.tunetrace.edit.number')}
              value={digits}
              error={!isNumber || isUsed}
              helperText={isUsed ? t('games.tunetrace.edit.number_used') : undefined}
              slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 5 } }}
              onChange={(event) => setDigits(event.target.value)}
            />
          )}
          {!row && <CardPhotoReader fields={form.fields} />}
          <SongFields form={form} autoFocus={!row} />
          {row?.change === 'corrected' && (
            <Button onClick={() => onUndo(row)}>{t('games.tunetrace.correct.reset')}</Button>
          )}
          {row && (
            <Button color="error" onClick={() => onRemove(row)}>
              {t('games.tunetrace.edit.remove')}
            </Button>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button
          disabled={!canSave || saving === 'next'}
          loading={saving === 'close'}
          onClick={() => void submit('close')}
        >
          {t('games.tunetrace.edit.save')}
        </Button>
        <Button
          variant="contained"
          disabled={!canSave || saving === 'close' || !hasNext(number)}
          loading={saving === 'next'}
          onClick={() => void submit('next')}
        >
          {t(`games.tunetrace.edit.${target.type === 'scanned' ? 'save_scan' : 'save_next'}`)}
        </Button>
      </DialogActions>
    </>
  );
};

/** Render it only while open. The dialog stays while "Save and next" goes from card to card. */
export const CardDialog: React.FC<CardDialogProps> = (props) => {
  const isPhone = useIsPhone();
  const { turn, onClose } = props;
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth fullScreen={isPhone}>
      <CardForm key={turn} {...props} />
    </Dialog>
  );
};

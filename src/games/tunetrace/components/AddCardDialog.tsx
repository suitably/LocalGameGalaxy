/**
 * Enters the song of a scanned card that no list has [ID: GAME-TUNETRACE-ADD-CARD]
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
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { useNotify } from '../../../hooks/notifyContextCore';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import { useSongForm } from '../hooks/useSongForm';
import type { AddedCard, Deck, SongCard } from '../logic/types';
import { CardPhotoReader } from './CardPhotoReader';
import { SongFields } from './SongFields';

interface AddCardDialogProps {
  card: SongCard;
  /** The card's deck, when this device knows it. */
  deck?: Deck;
  onSave: (card: AddedCard) => Promise<void>;
  onClose: () => void;
}

const NO_SONG = { title: '', artist: '', youtubeId: '' };

const AddCardForm: React.FC<AddCardDialogProps> = ({ card, deck, onSave, onClose }) => {
  const { t } = useTranslation();
  const notify = useNotify();
  const isPhone = useIsPhone();
  const form = useSongForm(NO_SONG);
  const [edition, setEdition] = useState('');
  const [saving, setSaving] = useState(false);
  const deckName = deck ? (deck.name ?? deck.id) : edition.trim();
  const { title, artist, youtubeId } = form.edited;
  const canSave = Boolean(deckName && title && artist && youtubeId) && form.hasListYear;

  const save = async () => {
    setSaving(true);
    try {
      const region = deck?.region ?? card.region;
      await onSave({ ...card, region, deckName, song: form.edited });
    } catch {
      notify(t('games.tunetrace.add.failed'), 'error');
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth fullScreen={isPhone}>
      <DialogTitleBar
        title={t('games.tunetrace.add.title', { number: Number(card.number) })}
        onClose={onClose}
      />
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="info">{t('games.tunetrace.add.spoiler')}</Alert>
          {!deck && (
            <TextField
              label={t('games.tunetrace.add.edition')}
              helperText={t('games.tunetrace.add.edition_hint', { deck: card.deck })}
              value={edition}
              onChange={({ target }) => setEdition(target.value)}
            />
          )}
          <CardPhotoReader fields={form.fields} />
          <SongFields form={form} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button
          variant="contained"
          size="large"
          fullWidth
          disabled={!canSave}
          loading={saving}
          onClick={() => void save()}
        >
          {t('games.tunetrace.add.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

/** First says that the card is unknown; the form opens on request. Render it only while open. */
export const AddCardDialog: React.FC<AddCardDialogProps> = (props) => {
  const { card, deck, onClose } = props;
  const { t } = useTranslation();
  const [isEntering, setIsEntering] = useState(false);
  if (isEntering) return <AddCardForm {...props} />;
  const number = Number(card.number);
  return (
    <ConfirmDialog
      open
      title={t('games.tunetrace.add.unknown_title')}
      message={
        deck
          ? t('games.tunetrace.add.unknown_song', { number, deck: deck.name ?? deck.id })
          : t('games.tunetrace.add.unknown_deck')
      }
      confirmText={t('games.tunetrace.add.button')}
      onCancel={onClose}
      onConfirm={() => setIsEntering(true)}
    />
  );
};

/**
 * Starts a deck by hand, or from the QR code of its first card [ID: GAME-TUNETRACE-NEW-DECK-FORM]
 */
import React, { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScannerRounded';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { QRScannerDialog } from '../../../components/connection/QRScannerDialog';
import { useNotify } from '../../../hooks/notifyContextCore';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import { parseCard } from '../logic/cards';
import { createDeck } from '../logic/library';
import { isDeckCode, newDeck, withCard, type NewDeckFields } from '../logic/newDeck';
import type { Deck, SongCard } from '../logic/types';
import { RegionField } from './RegionField';

interface NewDeckDialogProps {
  decks: readonly Deck[];
  /** `firstCard` is the card of the deck that was scanned. */
  onCreated: (deck: Deck, firstCard?: SongCard) => void;
  onClose: () => void;
}

/** Render it only while open. */
export const NewDeckDialog: React.FC<NewDeckDialogProps> = ({ decks, onCreated, onClose }) => {
  const { t, i18n } = useTranslation();
  const notify = useNotify();
  const isPhone = useIsPhone();
  const [fields, setFields] = useState<NewDeckFields>(() => ({
    name: '',
    region: i18n.language.slice(0, 2).toLowerCase(),
    code: '',
  }));
  const [card, setCard] = useState<SongCard | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProblem, setScanProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const change = (part: Partial<NewDeckFields>) => setFields((now) => ({ ...now, ...part }));

  const isCode = isDeckCode(fields.code);
  // The name does not matter for whether the deck is there already.
  const id = newDeck({ ...fields, name: '-' })?.id;
  const same = decks.find((deck) => deck.id === id);
  const deck = newDeck(fields);

  const codeHint = () => {
    if (!isCode) return t('games.tunetrace.create.code_wrong');
    if (same) return t('games.tunetrace.create.exists', { name: same.name ?? same.id });
    return t('games.tunetrace.create.code_hint');
  };
  const handleScan = (code: string) => {
    const scanned = parseCard(code);
    if (!scanned) return setScanProblem(t('games.tunetrace.scan.no_card'));
    setCard(scanned);
    setFields((now) => withCard(now, scanned));
    setIsScanning(false);
  };
  const create = async () => {
    if (!deck) return;
    setSaving(true);
    try {
      const created = await createDeck(deck);
      onCreated(created, card?.deck === created.id ? card : undefined);
    } catch {
      notify(t('games.tunetrace.create.failed'), 'error');
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth fullScreen={isPhone}>
      <DialogTitleBar title={t('games.tunetrace.create.title')} onClose={onClose} />
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {t('games.tunetrace.create.hint')}
          </Typography>
          <Button
            variant="outlined"
            startIcon={<QrCodeScannerIcon />}
            onClick={() => {
              setScanProblem(null);
              setIsScanning(true);
            }}
          >
            {t('games.tunetrace.create.scan')}
          </Button>
          <TextField
            label={t('games.tunetrace.add.edition')}
            helperText={t('games.tunetrace.create.name_hint')}
            value={fields.name}
            onChange={({ target }) => change({ name: target.value })}
          />
          <RegionField value={fields.region} onChange={(region) => change({ region })} />
          <TextField
            label={t('games.tunetrace.create.code')}
            helperText={codeHint()}
            error={!isCode || same !== undefined}
            value={fields.code}
            slotProps={{ htmlInput: { autoCapitalize: 'none', autoCorrect: 'off' } }}
            onChange={({ target }) => change({ code: target.value })}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button
          variant="contained"
          size="large"
          fullWidth
          disabled={!deck || same !== undefined}
          loading={saving}
          onClick={() => void create()}
        >
          {t('games.tunetrace.create.button')}
        </Button>
      </DialogActions>
      {isScanning && (
        <QRScannerDialog
          open
          lightCodes
          onClose={() => setIsScanning(false)}
          onScan={handleScan}
          title={t('games.tunetrace.create.scan')}
          description={scanProblem ?? t('games.tunetrace.scan.camera')}
        />
      )}
    </Dialog>
  );
};

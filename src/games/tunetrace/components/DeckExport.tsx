/**
 * Saves a deck as files that can be loaded again [ID: GAME-TUNETRACE-EXPORT]
 */
import React, { useState } from 'react';
import { Alert, Button, Dialog, DialogContent, Stack, Typography } from '@mui/material';
import SaveAltIcon from '@mui/icons-material/SaveAltRounded';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { useNotify } from '../../../hooks/notifyContextCore';
import { saveTextFile } from '../../../lib/saveTextFile';
import { exportDeck, exportName, presentCards, regionOf } from '../logic/deckExport';
import { loadDeckFile } from '../logic/library';
import { isRegion } from '../logic/newDeck';
import type { Deck, DeckChanges, TextFile } from '../logic/types';
import { RegionField } from './RegionField';

interface DeckExportProps {
  deck: Deck;
  changes: DeckChanges;
}

const ExportDialog: React.FC<DeckExportProps & { onClose: () => void }> = ({
  deck,
  changes,
  onClose,
}) => {
  const { t } = useTranslation();
  const notify = useNotify();
  // Undefined until the device's storage has answered.
  const file = useLiveQuery(() => loadDeckFile(deck.id).catch(() => null), [deck.id]);
  const known = regionOf(deck);
  const [typed, setTyped] = useState('');
  const region = known ?? typed;
  const needsRegion = file === null && !known;
  const isReady = file !== undefined && (!needsRegion || isRegion(region));
  const { name } = deck;

  const save = async (make: (deckFile: TextFile) => TextFile) => {
    try {
      const made = make(exportDeck(deck, file ?? null, changes, region));
      await saveTextFile(made.name, made.text, 'text/csv;charset=utf-8');
    } catch {
      notify(t('games.tunetrace.export.failed'), 'error');
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitleBar title={t('games.tunetrace.export.title')} onClose={onClose} />
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {t('games.tunetrace.export.hint')}
          </Typography>
          {file === null && !deck.isOwn && (
            <Alert severity="info">{t('games.tunetrace.export.no_file')}</Alert>
          )}
          {needsRegion && <RegionField value={typed} onChange={setTyped} />}
          <Button
            variant="contained"
            startIcon={<SaveAltIcon />}
            disabled={!isReady}
            onClick={() => void save((made) => made)}
          >
            {t('games.tunetrace.export.cards')}
          </Button>
          {name && (
            <>
              <Typography variant="body2" color="text.secondary">
                {t('games.tunetrace.export.name_hint')}
              </Typography>
              <Button
                variant="outlined"
                startIcon={<SaveAltIcon />}
                disabled={!isReady}
                onClick={() => void save((made) => exportName(made.name, name))}
              >
                {t('games.tunetrace.export.name')}
              </Button>
            </>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
};

/** The button of the deck editor and its dialog. */
export const DeckExport: React.FC<DeckExportProps> = (props) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button
        variant="outlined"
        startIcon={<SaveAltIcon />}
        disabled={!presentCards(props.deck).length}
        onClick={() => setIsOpen(true)}
      >
        {t('games.tunetrace.export.open')}
      </Button>
      {isOpen && <ExportDialog {...props} onClose={() => setIsOpen(false)} />}
    </>
  );
};

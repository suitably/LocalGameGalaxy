/**
 * All cards of a deck in one place: find, edit, add and remove them, or enter many by scanning
 * [ID: GAME-TUNETRACE-DECK-EDITOR]
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, List, Stack, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScannerRounded';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { EmptyState } from '../../../components/common/EmptyState';
import { useNotify } from '../../../hooks/notifyContextCore';
import { useDeckChanges } from '../hooks/useDeckChanges';
import { useDeckEditor } from '../hooks/useDeckEditor';
import { useDeckName } from '../hooks/useDeckName';
import type { DeckRow } from '../logic/deckRows';
import { loadDeckFile } from '../logic/library';
import type { Deck, SongCard } from '../logic/types';
import { CardDialog } from './CardDialog';
import { DeckComparison } from './DeckComparison';
import { DeckExport } from './DeckExport';
import { DeckFilters } from './DeckFilters';
import { DeckRowItem } from './DeckRowItem';
import { DeckSubmission } from './DeckSubmission';
import { EntryScanner } from './EntryScanner';

interface DeckEditorViewProps {
  deck: Deck;
  /** Every deck of this device: a corrected song is corrected in all of them. */
  decks: readonly Deck[];
  /** The card that was scanned to create the deck; its form is open at the start. */
  firstCard?: SongCard;
}

export const DeckEditorView: React.FC<DeckEditorViewProps> = ({ deck, decks, firstCard }) => {
  const { t } = useTranslation();
  const nameOf = useDeckName();
  const notify = useNotify();
  const editor = useDeckEditor(deck, firstCard);
  const { changes, sent } = useDeckChanges(deck);
  // Undefined until the device's storage has answered.
  const file = useLiveQuery(() => loadDeckFile(deck.id).catch(() => null), [deck.id]);
  const { rows, visible, target, scanning, close } = editor;
  /** An added card about to be deleted: nothing brings it back. */
  const [deleting, setDeleting] = useState<DeckRow | null>(null);

  const run = async (change: Promise<void>) => {
    close();
    try {
      await change;
    } catch {
      notify(t('games.tunetrace.add.failed'), 'error');
    }
  };
  const undo = (row: DeckRow) =>
    row.change === 'added' ? setDeleting(row) : void run(editor.undo(row));
  const remove = (row: DeckRow) =>
    row.change === 'added' ? setDeleting(row) : void run(editor.remove(row));
  // The same function for every render, so that a change redraws only the rows it is about.
  const latestUndo = useRef(undo);
  useEffect(() => {
    latestUndo.current = undo;
  });
  const undoRow = useCallback((row: DeckRow) => latestUndo.current(row), []);

  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h2" sx={{ overflowWrap: 'anywhere' }}>
        {nameOf(deck)}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('games.tunetrace.edit.hint')}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        <Button variant="contained" startIcon={<QrCodeScannerIcon />} onClick={editor.startScan}>
          {t('games.tunetrace.edit.scan')}
        </Button>
        <Button variant="outlined" startIcon={<AddIcon />} onClick={editor.addCard}>
          {t('games.tunetrace.edit.add')}
        </Button>
        <DeckExport deck={deck} changes={changes} />
      </Stack>
      {/* Changes from before the deck was saved as a file have to be found first. */}
      {file && !file.isList && <DeckComparison deck={deck} />}
      {(file === null || file?.isList) && <DeckSubmission changes={changes} decks={decks} />}
      <DeckFilters {...editor} />
      {visible.length ? (
        <List disablePadding>
          {visible.map((row) => (
            <DeckRowItem
              key={row.number}
              row={row}
              isSent={sent.has(row.number)}
              onOpen={editor.openRow}
              onUndo={undoRow}
            />
          ))}
        </List>
      ) : (
        <EmptyState
          message={t(rows.length ? 'games.tunetrace.edit.no_match' : 'games.tunetrace.edit.empty')}
        />
      )}
      {target && (
        <CardDialog
          target={target}
          turn={editor.turn}
          hasNext={editor.hasNext}
          isTaken={editor.isTaken}
          save={editor.save}
          onUndo={undo}
          onRemove={remove}
          onClose={close}
        />
      )}
      {scanning && (
        <EntryScanner
          deck={deck}
          rows={rows}
          saved={scanning.saved}
          onEnter={editor.enterScanned}
          onClose={editor.stopScan}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        message={t('games.tunetrace.edit.delete_question', { number: Number(deleting?.number) })}
        confirmText={t('common.delete')}
        confirmColor="error"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) void run(editor.undo(deleting));
          setDeleting(null);
        }}
      />
    </Stack>
  );
};

/**
 * Camera of the quick entry: reads the number of the next card to enter [ID: GAME-TUNETRACE-ENTRY-SCAN]
 */
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QRScannerDialog } from '../../../components/connection/QRScannerDialog';
import { scanForEntry, type DeckRow } from '../logic/deckRows';
import type { Deck, Song, SongCard } from '../logic/types';

interface EntryScannerProps {
  deck: Deck;
  rows: readonly DeckRow[];
  /** Number of the card that was entered just before. */
  saved?: string;
  onEnter: (card: SongCard, song?: Song) => void;
  onClose: () => void;
}

/** Render it only while scanning. */
export const EntryScanner: React.FC<EntryScannerProps> = ({
  deck,
  rows,
  saved,
  onEnter,
  onClose,
}) => {
  const { t } = useTranslation();
  const [hint, setHint] = useState(() =>
    saved
      ? t('games.tunetrace.edit.scan_next', { number: Number(saved) })
      : t('games.tunetrace.scan.camera'),
  );

  const handleScan = (code: string) => {
    const found = scanForEntry(code, deck, rows);
    switch (found.type) {
      case 'enter':
        return onEnter(found.card, found.song);
      case 'known':
        // The card just entered is still in front of the camera.
        if (found.number === saved) return;
        return setHint(t('games.tunetrace.edit.scan_known', { number: Number(found.number) }));
      case 'other_deck':
        return setHint(t('games.tunetrace.edit.scan_other_deck'));
      case 'no_card':
        return setHint(t('games.tunetrace.scan.no_card'));
    }
  };
  // The camera keeps the function it was started with, before the last card was in the list.
  const latest = useRef(handleScan);
  useEffect(() => {
    latest.current = handleScan;
  });

  return (
    <QRScannerDialog
      open
      lightCodes
      onClose={onClose}
      onScan={(code) => latest.current(code)}
      title={t('games.tunetrace.edit.scan')}
      description={hint}
    />
  );
};

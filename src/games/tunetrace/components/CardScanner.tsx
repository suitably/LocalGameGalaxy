/**
 * Camera dialog for song cards; says what is wrong with a card it cannot play [ID: GAME-TUNETRACE-SCAN]
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QRScannerDialog } from '../../../components/connection/QRScannerDialog';
import type { CardLookup } from '../logic/types';

interface CardScannerProps {
  onScan: (code: string) => CardLookup;
  onClose: () => void;
  /** The card belongs to a deck that is not on this device. */
  onUnknownDeck: (code: string, deck: string) => void;
}

/** Render it only while scanning: every opening starts with the plain hint again. */
export const CardScanner: React.FC<CardScannerProps> = ({ onScan, onClose, onUnknownDeck }) => {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<string | null>(null);

  const handleScan = (code: string) => {
    const found = onScan(code);
    switch (found.type) {
      case 'song':
        return onClose();
      case 'no_card':
        return setProblem(t('games.tunetrace.scan.no_card'));
      case 'unknown_deck':
        return onUnknownDeck(code, found.deck);
      case 'unknown_song':
        return setProblem(t('games.tunetrace.scan.unknown_song', { number: found.number }));
    }
  };

  return (
    <QRScannerDialog
      open
      lightCodes
      onClose={onClose}
      onScan={handleScan}
      title={t('games.tunetrace.scan.button')}
      description={problem ?? t('games.tunetrace.scan.camera')}
    />
  );
};

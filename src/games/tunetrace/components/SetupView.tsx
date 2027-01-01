/**
 * Start screen of TuneTrace: scan a card, or play from a playlist [ID: GAME-TUNETRACE-SETUP]
 */
import React from 'react';
import { Button, Card, Typography } from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScannerRounded';
import { useTranslation } from 'react-i18next';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';
import type { Deck } from '../logic/types';
import { AddedCards } from './AddedCards';
import { PlaylistCard } from './PlaylistCard';

interface SetupViewProps {
  decks: readonly Deck[];
  isReady: boolean;
  onPlay: (deck: Deck) => void;
  onPlayTimeline: (deck: Deck) => void;
  onEdit: (deck: Deck) => void;
  onScan: () => void;
  onLoadMore: () => void;
  onCreate: () => void;
}

export const SetupView: React.FC<SetupViewProps> = ({ onScan, ...playlists }) => {
  const { t } = useTranslation();
  return (
    <>
      <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
        <Typography variant="h6" component="h2">
          {t('games.tunetrace.scan.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('games.tunetrace.scan.hint')}
        </Typography>
        <Button variant="contained" fullWidth startIcon={<QrCodeScannerIcon />} onClick={onScan}>
          {t('games.tunetrace.scan.button')}
        </Button>
      </Card>
      <PlaylistCard {...playlists} />
      <AddedCards />
    </>
  );
};

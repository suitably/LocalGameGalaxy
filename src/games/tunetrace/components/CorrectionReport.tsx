/**
 * After a correction: hands it on to everyone [ID: GAME-TUNETRACE-CORRECTION-REPORT]
 */
import React from 'react';
import { Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { sendCorrection } from '../logic/correctionPr';
import { reportUrl } from '../logic/corrections';
import type { Deck, Song } from '../logic/types';
import { CollectionReport } from './CollectionReport';

interface CorrectionReportProps {
  song: Song;
  decks: readonly Deck[];
  onClose: () => void;
}

export const CorrectionReport: React.FC<CorrectionReportProps> = ({ song, decks, onClose }) => {
  const { t } = useTranslation();
  return (
    <CollectionReport
      texts={{
        hint: t('games.tunetrace.report.hint'),
        hintKey: t('games.tunetrace.report.hint_key'),
        sent: t('games.tunetrace.report.sent'),
        nothing: t('games.tunetrace.report.nothing'),
      }}
      onSend={(token) => sendCorrection(song, decks, token)}
      issueUrls={[reportUrl(song, decks)]}
      onClose={onClose}
    >
      <Alert severity="success">{t('games.tunetrace.correct.saved')}</Alert>
    </CollectionReport>
  );
};

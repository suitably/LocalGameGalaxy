/**
 * Host: scan a guest's answer code for a direct connection [ID: COMP-PARTY-DIRECT-SCAN]
 * (ADR-0014 path B). Shown under the invite QR code.
 */
import React, { useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScannerRounded';
import { useTranslation } from 'react-i18next';
import { QRScannerDialog } from '../../../components/connection/QRScannerDialog';
import type { ScanResult } from '../../../modules/party';

interface Props {
  guests: number;
  acceptScan: (text: string) => Promise<ScanResult>;
  /** The scanner is needed here: the card must not fold when somebody else joins meanwhile. */
  onScanStart: () => void;
  /** What scanning does here (host, or a participant adding a player for the host). */
  hint: string;
}

const SEVERITY = { accepted: 'success', refused: 'warning', 'not-an-answer': 'warning' } as const;

export const PartyDirectScan: React.FC<Props> = ({ guests, acceptScan, onScanStart, hint }) => {
  const { t } = useTranslation();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);

  const handleScan = (text: string) => {
    setScannerOpen(false);
    void acceptScan(text).then(setResult);
  };

  return (
    <Box display="flex" flexDirection="column" alignItems="center" gap={1}>
      <Typography variant="caption" color="text.secondary" textAlign="center">
        {hint}
      </Typography>
      <Button
        size="small"
        variant="outlined"
        startIcon={<QrCodeScannerIcon />}
        onClick={() => {
          onScanStart();
          setScannerOpen(true);
        }}
        sx={{ fontWeight: 'bold', borderRadius: 2 }}
      >
        {t('party.direct.scanGuest')}
      </Button>
      {result && (
        <Alert severity={SEVERITY[result]} onClose={() => setResult(null)} sx={{ width: '100%' }}>
          {t(`party.direct.scan_${result === 'not-an-answer' ? 'other' : result}`)}
        </Alert>
      )}
      {guests > 0 && (
        <Typography variant="caption" color="success.main" fontWeight={600}>
          {t('party.direct.guestsConnected', { count: guests })}
        </Typography>
      )}
      <QRScannerDialog
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScan}
        title={t('party.direct.scanTitle')}
        description={t('party.direct.scanDescription')}
      />
    </Box>
  );
};

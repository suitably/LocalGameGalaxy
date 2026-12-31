/**
 * "Nexumia app on the TV" in the Show-on-TV dialog [ID: COMP-TV-APP-PAIRING]
 *
 * The TV app shows a code (and the same code as QR, `src/features/tv/TvStartScreen.tsx`). The
 * host types or scans it here; the phone then sends `screenRoute` to the TV, which opens it.
 */
import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  TextField,
  Typography,
} from '@mui/material';
import QrCodeScannerRoundedIcon from '@mui/icons-material/QrCodeScannerRounded';
import { useTranslation } from 'react-i18next';
import { QRScannerDialog } from '../connection/QRScannerDialog';
import { parsePairingInput } from '../../lib/tvPairing';
import { useTvAppPairing, type TvAppPairingOutcome } from '../../hooks/useTvAppPairing';

/** Pairs with one code while mounted (the link closes on unmount). */
const PairingProgress: React.FC<{
  code: string;
  route: string;
  onDone: (outcome: TvAppPairingOutcome) => void;
}> = ({ code, route, onDone }) => {
  const { t } = useTranslation();
  const status = useTvAppPairing(code, route, onDone);
  return (
    <Alert severity="info" icon={<CircularProgress size={20} />} role="status">
      {t(`secondScreen.tvAppStatus.${status}`)}
    </Alert>
  );
};

const OUTCOME_SEVERITY: Record<TvAppPairingOutcome, 'success' | 'warning' | 'error'> = {
  opened: 'success',
  rejected: 'error',
  timeout: 'warning',
};

type PairingState =
  | { kind: 'idle' }
  | { kind: 'pairing'; code: string }
  | { kind: 'done'; outcome: TvAppPairingOutcome };

export const TvAppPairing: React.FC<{ screenRoute: string }> = ({ screenRoute }) => {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [pairing, setPairing] = useState<PairingState>({ kind: 'idle' });
  const [scanning, setScanning] = useState(false);

  const pair = (text: string) => {
    const parsed = parsePairingInput(text);
    setInvalid(parsed === null);
    if (parsed) setPairing({ kind: 'pairing', code: parsed });
  };

  return (
    <Box display="flex" flexDirection="column" gap={1.5}>
      <Typography variant="subtitle2" component="h3">
        {t('secondScreen.tvApp')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('secondScreen.tvAppDesc')}
      </Typography>
      <Box
        component="form"
        display="flex"
        gap={1}
        alignItems="flex-start"
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          pair(input);
        }}
      >
        <TextField
          size="small"
          label={t('secondScreen.tvAppCode')}
          value={input}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
          error={invalid}
          helperText={invalid ? t('secondScreen.tvAppInvalid') : undefined}
          slotProps={{
            htmlInput: { maxLength: 9, autoCapitalize: 'characters', spellCheck: false },
          }}
          sx={{ flex: 1 }}
        />
        <IconButton aria-label={t('secondScreen.tvAppScan')} onClick={() => setScanning(true)}>
          <QrCodeScannerRoundedIcon />
        </IconButton>
        <Button type="submit" variant="outlined" sx={{ mt: 0.25 }}>
          {t('secondScreen.tvAppConnect')}
        </Button>
      </Box>
      {pairing.kind === 'pairing' && (
        <PairingProgress
          key={pairing.code}
          code={pairing.code}
          route={screenRoute}
          onDone={(outcome) => setPairing({ kind: 'done', outcome })}
        />
      )}
      {pairing.kind === 'done' && (
        <Alert severity={OUTCOME_SEVERITY[pairing.outcome]} role="status">
          {t(`secondScreen.tvAppStatus.${pairing.outcome}`)}
        </Alert>
      )}
      <QRScannerDialog
        open={scanning}
        onClose={() => setScanning(false)}
        withoutCamera={t('secondScreen.tvAppWithoutCamera')}
        onScan={(text) => {
          setScanning(false);
          setInput(parsePairingInput(text) ?? text);
          pair(text);
        }}
      />
    </Box>
  );
};

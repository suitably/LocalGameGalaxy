/**
 * "Use as screen" start page of the TV app [ID: COMP-TV-START-SCREEN]
 *
 * Shows a pairing code and its QR code (`logic/tvPairing.ts`); the host phone enters or scans it
 * in "Show on TV" and the TV opens the screen route it sends. Back leaves a screen view to this
 * page (the app's default back) and here closes the app.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Paper, Stack, Typography } from '@mui/material';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { TvThemeProvider } from '../../components/common/TvThemeProvider';
import { registerBackHandler } from '../../lib/backButton';
import { formatPairingCode, pairingQrText } from '../../lib/tvPairing';
import { useDpadFocus } from './useDpadFocus';
import { useTvPairingReceiver } from './useTvPairingReceiver';

/** A phone or a narrow window: text above the QR code instead of beside it. */
const NARROW = '@media (orientation: portrait), (max-width: 599.95px)';

/** Big enough to hit from the couch, with a ring that shows where the remote's focus is. */
const button = {
  fontSize: '1.25rem',
  px: 4,
  py: 1.5,
  '&.Mui-focusVisible, &:focus-visible': {
    outline: '4px solid',
    outlineColor: 'primary.main',
    outlineOffset: 4,
  },
} as const;

function TvStartContent() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const openRoute = useCallback((route: string) => navigate(route), [navigate]);
  const { code, renew, unreachable } = useTvPairingReceiver(openRoute);
  const rootRef = useRef<HTMLDivElement>(null);
  useDpadFocus(rootRef);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    return registerBackHandler(() => {
      void CapacitorApp.exitApp();
      return true;
    });
  }, []);

  return (
    <Box
      ref={rootRef}
      component="main"
      sx={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'min(6vw, 64px)',
        px: 'min(6vw, 96px)',
        py: 3,
        [NARROW]: { flexDirection: 'column' },
      }}
    >
      <Stack
        spacing="min(3dvh, 24px)"
        sx={{
          flex: '1 1 0',
          minWidth: 0,
          maxWidth: 760,
          [NARROW]: { flex: '0 0 auto', width: '100%' },
        }}
      >
        <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
          {t('tvApp.title')}
        </Typography>
        <Typography color="text.secondary">{t('tvApp.intro')}</Typography>
        <Typography
          aria-label={t('tvApp.codeLabel')}
          sx={{
            fontFamily: 'monospace',
            fontWeight: 700,
            fontSize: 'min(4.5rem, 13dvh)',
            letterSpacing: '0.1em',
            lineHeight: 1.1,
            whiteSpace: 'nowrap',
            [NARROW]: { fontSize: 'min(4.5rem, 13dvh, 16vw)' },
          }}
        >
          {formatPairingCode(code)}
        </Typography>
        {unreachable ? (
          <Alert severity="warning">{t('tvApp.offline')}</Alert>
        ) : (
          <Stack direction="row" spacing={2} alignItems="center">
            <CircularProgress size={24} />
            <Typography color="text.secondary">{t('tvApp.waiting')}</Typography>
          </Stack>
        )}
        <Stack
          direction="row"
          useFlexGap
          spacing={3}
          sx={{ [NARROW]: { flexDirection: 'column', gap: 2 } }}
        >
          <Button data-dpad autoFocus variant="contained" size="large" onClick={renew} sx={button}>
            {t('tvApp.newCode')}
          </Button>
          <Button
            data-dpad
            variant="outlined"
            size="large"
            onClick={() => navigate('/')}
            sx={button}
          >
            {t('tvApp.openHub')}
          </Button>
        </Stack>
      </Stack>
      <Paper
        sx={{
          p: 'min(3dvh, 24px)',
          bgcolor: 'common.white',
          borderRadius: 4,
          width: 'min(36vw, 62dvh)',
          [NARROW]: { width: 'min(72vw, 45dvh)' },
          flexShrink: 0,
          lineHeight: 0,
        }}
      >
        <QRCodeSVG
          value={pairingQrText(code)}
          size={256}
          style={{ width: '100%', height: 'auto' }}
        />
      </Paper>
    </Box>
  );
}

export function TvStartScreen() {
  return (
    <TvThemeProvider>
      <TvStartContent />
    </TvThemeProvider>
  );
}

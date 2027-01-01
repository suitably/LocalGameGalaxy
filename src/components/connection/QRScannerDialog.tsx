import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Box,
  Alert,
  CircularProgress,
} from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScannerRounded';
import { useTranslation } from 'react-i18next';
import type { openQrCamera as OpenQrCamera } from './qrCamera';
import { cameraFailureOf, type CameraFailure } from './cameraFailure';

const SCANNER_ELEMENT_ID = 'qr-scanner-reader';
const LIGHT_CODE_ELEMENT_ID = 'qr-scanner-light-codes';

/** Lets the dialog render before the scanner attaches to it. */
const ATTACH_DELAY_MS = 300;

type Failure = CameraFailure | 'notLoaded';

export interface QRScannerDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called with the raw decoded text when a QR code is successfully scanned */
  onScan: (decodedText: string) => void;
  /** Replaces the default title (translated by the caller). */
  title?: string;
  /** Replaces the default hint about what to scan (translated by the caller). */
  description?: string;
  /** Also read light codes on a dark ground, as printed on some playing cards. */
  lightCodes?: boolean;
  /** What to do instead when the camera does not open, if there is a way (translated by the caller). */
  withoutCamera?: string;
}

/**
 * QRScannerDialog – a camera scanner inside a MUI Dialog. Works both in the browser and inside a
 * Capacitor Android WebView (requires android.permission.CAMERA in manifest).
 * The dialog itself is small and opens at once; the scanner library behind `qrCamera.ts` is loaded
 * only then, so a page with a scan button does not load it (#2594).
 */
export const QRScannerDialog: React.FC<QRScannerDialogProps> = ({
  open,
  onClose,
  onScan,
  title,
  description,
  lightCodes = false,
  withoutCamera,
}) => {
  const { t } = useTranslation();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isStarting, setIsStarting] = useState(false);

  // Start scanner when dialog opens, and again on "Try again"
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let closeCamera = () => {};

    const fail = (reason: Failure, err: unknown) => {
      if (cancelled) return;
      console.error(`[QRScannerDialog] ${reason}:`, err);
      setIsStarting(false);
      setFailure(reason);
    };

    const startScanner = async () => {
      setFailure(null);
      setIsStarting(true);

      let openQrCamera: typeof OpenQrCamera;
      try {
        [{ openQrCamera }] = await Promise.all([
          import('./qrCamera'),
          new Promise<void>((resolve) => setTimeout(resolve, ATTACH_DELAY_MS)),
        ]);
      } catch (err: unknown) {
        fail('notLoaded', err);
        return;
      }
      if (cancelled) return;

      try {
        const camera = openQrCamera({
          elementId: SCANNER_ELEMENT_ID,
          lightCodesElementId: lightCodes ? LIGHT_CODE_ELEMENT_ID : undefined,
          onScan,
        });
        closeCamera = camera.close;
        await camera.started;
        if (!cancelled) setIsStarting(false);
      } catch (err: unknown) {
        fail(cameraFailureOf(err), err);
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      closeCamera();
    };
  }, [open, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Dialog
      open={open}
      onClose={() => onClose()}
      maxWidth="sm"
      fullWidth
      PaperProps={{
        sx: {},
      }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1 }}>
        <QrCodeScannerIcon sx={{ color: 'secondary.main' }} />
        <Typography variant="h6" component="span" sx={{ fontWeight: 700 }}>
          {title ?? t('qrScanner.title')}
        </Typography>
      </DialogTitle>

      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {description ?? t('qrScanner.description')}
        </Typography>

        {/* Camera viewfinder – html5-qrcode mounts into this div */}
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            borderRadius: 2,
            overflow: 'hidden',
            bgcolor: 'common.black',
            minHeight: 280,
            display: failure ? 'none' : 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isStarting && (
            <Box
              sx={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                zIndex: 10,
                bgcolor: 'rgba(0,0,0,0.7)',
              }}
            >
              <CircularProgress size={48} sx={{ color: 'secondary.main' }} />
              <Typography variant="body2" color="text.secondary">
                {t('qrScanner.starting')}
              </Typography>
            </Box>
          )}
          {/* html5-qrcode renders into this element */}
          <div id={SCANNER_ELEMENT_ID} style={{ width: '100%' }} />
          {lightCodes && <div id={LIGHT_CODE_ELEMENT_ID} hidden />}
        </Box>

        {failure && (
          <Alert severity="error">
            {t(`qrScanner.${failure}`)} {withoutCamera}
          </Alert>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={() => onClose()} variant="outlined">
          {t('common.cancel')}
        </Button>
        {failure && failure !== 'missing' && (
          <Button onClick={() => setAttempt((n) => n + 1)} variant="contained">
            {t('common.retry')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

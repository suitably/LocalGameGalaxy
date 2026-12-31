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
import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode';
import { readLightCodes } from './lightCodeReader';
import { cameraFailureOf, type CameraFailure } from './cameraFailure';

const SCANNER_ELEMENT_ID = 'qr-scanner-reader';
const LIGHT_CODE_ELEMENT_ID = 'qr-scanner-light-codes';

/**
 * Turns the camera off if it is on. Asks `getState()`, not `isScanning`: that one only turns true
 * with the first camera picture, later than the camera itself. No `clear()`: `stop()` removes what
 * the scanner drew, while `clear()` would also empty the view of a dialog that was opened again.
 */
const releaseCamera = async (scanner: Html5Qrcode) => {
  if (scanner.getState() === Html5QrcodeScannerState.NOT_STARTED) return;
  try {
    await scanner.stop();
  } catch {
    // already stopping
  }
};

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
 * QRScannerDialog – Renders an Html5Qrcode camera scanner inside a MUI Dialog.
 * Uses the html5-qrcode library which works both in the browser and inside a
 * Capacitor Android WebView (requires android.permission.CAMERA in manifest).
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
  const [failure, setFailure] = useState<CameraFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isStarting, setIsStarting] = useState(false);

  // Start scanner when dialog opens, and again on "Try again"
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let scanner: Html5Qrcode | null = null;
    let stopLightCodes = () => {};

    const startScanner = async () => {
      setFailure(null);
      setIsStarting(true);

      // Small delay to let the Dialog DOM render before we attach
      await new Promise<void>((resolve) => setTimeout(resolve, 300));
      if (cancelled) return;

      try {
        scanner = new Html5Qrcode(SCANNER_ELEMENT_ID);

        await scanner.start(
          { facingMode: 'environment' }, // prefer back camera
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            if (!cancelled) {
              onScan(decodedText);
            }
          },
          () => {
            // scan failure – ignore, keep scanning
          },
        );
        if (cancelled) {
          // Closed while the camera was starting: nobody else can turn it off any more
          void releaseCamera(scanner);
          return;
        }
        setIsStarting(false);
        const viewfinder = document.getElementById(SCANNER_ELEMENT_ID);
        if (lightCodes && viewfinder) {
          stopLightCodes = readLightCodes(viewfinder, LIGHT_CODE_ELEMENT_ID, onScan);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setIsStarting(false);
          console.error('[QRScannerDialog] camera did not start:', err);
          setFailure(cameraFailureOf(err));
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      stopLightCodes();
      if (scanner) void releaseCamera(scanner);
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

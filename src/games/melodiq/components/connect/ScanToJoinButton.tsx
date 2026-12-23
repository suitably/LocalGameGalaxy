import React, { useState } from 'react';
import { Button } from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScannerRounded';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { QRScannerDialog } from '../../../../components/connection/QRScannerDialog';
import { applyScannedLink } from '../../logic/scannedLink';

/** Turns this device into a phone of another Melodiq host by scanning that host's QR code. */
export const ScanToJoinButton: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        startIcon={<QrCodeScannerIcon />}
        onClick={() => setOpen(true)}
        sx={{ minHeight: 44, textAlign: 'left' }}
      >
        {t('connection.scan_to_join')}
      </Button>
      <QRScannerDialog
        open={open}
        onClose={() => setOpen(false)}
        onScan={(text) => {
          setOpen(false);
          const target = applyScannedLink(text);
          if (target) navigate(target);
        }}
      />
    </>
  );
};

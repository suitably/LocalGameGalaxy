/**
 * "Join a room": a guest's way in without the phone's own camera app [ID: COMP-PARTY-JOIN-ROOM] (#1284)
 *
 * Scan the host's QR code or paste the invite link. A typed room code is answered at once: it
 * does not open an encrypted room.
 */
import React, { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
  type ButtonProps,
} from '@mui/material';
import LoginRoundedIcon from '@mui/icons-material/LoginRounded';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScannerRounded';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { QRScannerDialog } from '../../../components/connection/QRScannerDialog';
import { universalPartyManager } from '../../../modules/party';
import { readJoinInput, type JoinInput } from '../logic/joinInput';

type Problem = Exclude<JoinInput['kind'], 'invite'>;

const JoinRoomDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [scanning, setScanning] = useState(false);
  const [refused, setRefused] = useState<Problem | null>(null);
  // Said while typing, so nobody waits for a room that cannot open.
  const problem = refused ?? (readJoinInput(text).kind === 'code' ? 'code' : null);

  const join = (input: string) => {
    const result = readJoinInput(input);
    if (result.kind !== 'invite') {
      setRefused(result.kind);
      return;
    }
    universalPartyManager.makeWayFor(result.roomId, result.roomKey);
    onClose();
    navigate(result.target);
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) join(text);
        }}
      >
        <DialogTitle sx={{ fontWeight: 800 }}>{t('party.join.title')}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" mb={2}>
            {t('party.join.desc')}
          </Typography>
          <Button
            fullWidth
            // One main button at a time: with a link typed in, that is "Join".
            variant={text.trim() ? 'outlined' : 'contained'}
            startIcon={<QrCodeScannerIcon />}
            onClick={() => {
              setRefused(null);
              setScanning(true);
            }}
            sx={{ minHeight: 48, mb: 3 }}
          >
            {t('party.join.scan')}
          </Button>
          <TextField
            fullWidth
            label={t('party.join.linkLabel')}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setRefused(null);
            }}
            error={problem !== null}
            helperText={problem && t(`party.join.${problem}`)}
            slotProps={{
              htmlInput: { autoComplete: 'off', autoCapitalize: 'off', spellCheck: false },
              formHelperText: { role: 'alert' },
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} sx={{ minHeight: 44 }}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="contained" disabled={!text.trim()} sx={{ minHeight: 44 }}>
            {t('party.join.submit')}
          </Button>
        </DialogActions>
      </form>
      <QRScannerDialog
        open={scanning}
        onClose={() => setScanning(false)}
        onScan={(scanned) => {
          setScanning(false);
          setText('');
          join(scanned);
        }}
        title={t('party.join.scan')}
        description={t('party.join.scanDesc')}
        withoutCamera={t('party.join.withoutCamera')}
      />
    </Dialog>
  );
};

interface JoinRoomButtonProps extends Pick<ButtonProps, 'variant' | 'fullWidth' | 'sx'> {
  /** False takes only the button away; a dialog that is already open stays. */
  offered?: boolean;
}

export const JoinRoomButton: React.FC<JoinRoomButtonProps> = ({ offered = true, ...button }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      {offered && (
        <Button {...button} startIcon={<LoginRoundedIcon />} onClick={() => setOpen(true)}>
          {t('party.join.title')}
        </Button>
      )}
      {open && <JoinRoomDialog onClose={() => setOpen(false)} />}
    </>
  );
};

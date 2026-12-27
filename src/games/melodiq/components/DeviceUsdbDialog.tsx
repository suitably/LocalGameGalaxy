import React, { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { signInToUsdb, signOutOfUsdb, usdbUsername } from '../../../lib/deviceSongs';
import { isUsdbLoginRequiredError } from '../utils/usdbNavigation';

interface DeviceUsdbDialogProps {
  open: boolean;
  onClose: (signedIn: boolean) => void;
}

/** The form is mounted with the dialog's content, so every opening starts fresh. */
const UsdbSignInForm: React.FC<Pick<DeviceUsdbDialogProps, 'onClose'>> = ({ onClose }) => {
  const { t } = useTranslation();
  const [account, setAccount] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<'login_refused' | 'unreachable' | null>(null);

  useEffect(() => {
    let isOpen = true;
    usdbUsername()
      .then((name) => {
        if (!isOpen || !name) return;
        setAccount(name);
        setUsername((typed) => typed || name);
      })
      .catch(() => undefined); // nothing stored that can be read: sign in anew
    return () => {
      isOpen = false;
    };
  }, []);

  const run = async (action: () => Promise<void>, signedIn: boolean) => {
    setIsBusy(true);
    setErrorKey(null);
    try {
      await action();
      onClose(signedIn);
    } catch (e) {
      setErrorKey(isUsdbLoginRequiredError(e) ? 'login_refused' : 'unreachable');
      setIsBusy(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void run(() => signInToUsdb(username.trim(), password), true);
  };

  return (
    <form onSubmit={submit}>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {t('melodiq.device_songs.sign_in_desc')}
        </Typography>
        {account && (
          <Typography variant="body2">
            {t('melodiq.device_songs.signed_in_as', { name: account })}
          </Typography>
        )}
        <TextField
          label={t('server.usdb.username')}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          fullWidth
        />
        <TextField
          label={t('server.usdb.password')}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          fullWidth
        />
        {errorKey && <Alert severity="error">{t(`melodiq.device_songs.${errorKey}`)}</Alert>}
      </DialogContent>
      <DialogActions>
        {account && (
          <Button color="error" disabled={isBusy} onClick={() => void run(signOutOfUsdb, false)}>
            {t('melodiq.device_songs.sign_out')}
          </Button>
        )}
        <Button onClick={() => onClose(false)}>{t('common.cancel')}</Button>
        <Button
          type="submit"
          variant="contained"
          loading={isBusy}
          disabled={!username.trim() || !password}
        >
          {t('melodiq.device_songs.sign_in')}
        </Button>
      </DialogActions>
    </form>
  );
};

/** Sign-in to usdb.animux.de for the Android app, which asks it without a companion server. */
export const DeviceUsdbDialog: React.FC<DeviceUsdbDialogProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={() => onClose(false)} fullWidth maxWidth="xs">
      <DialogTitle>{t('melodiq.device_songs.usdb_account')}</DialogTitle>
      <UsdbSignInForm onClose={onClose} />
    </Dialog>
  );
};

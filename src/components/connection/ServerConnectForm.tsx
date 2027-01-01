import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Switch,
  TextField,
} from '@mui/material';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import { useTranslation } from 'react-i18next';
import { useServerConnectForm } from './hooks/useServerConnectForm';

interface ServerConnectFormProps {
  id: string;
  /** Start with the stored address; false while only the built-in guess is there. */
  prefillAddress: boolean;
  onConnected: () => void;
}

/** Address (or pairing link) and token of the companion server. */
export const ServerConnectForm: React.FC<ServerConnectFormProps> = ({
  id,
  prefillAddress,
  onConnected,
}) => {
  const { t } = useTranslation();
  const form = useServerConnectForm(prefillAddress, onConnected);
  const [showToken, setShowToken] = useState(false);

  return (
    <Box
      component="form"
      id={id}
      noValidate
      onSubmit={(e: React.FormEvent) => {
        e.preventDefault();
        void form.connect();
      }}
      sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 2.5 }}
    >
      <TextField
        label={t('server.connect.address')}
        helperText={t('server.connect.address_hint')}
        placeholder="192.168.1.20:3000"
        value={form.address}
        onChange={(e) => form.setAddress(e.target.value)}
        fullWidth
        size="small"
        slotProps={{
          htmlInput: { inputMode: 'url', autoCapitalize: 'none', spellCheck: false },
        }}
      />
      <TextField
        label={t('server.token')}
        placeholder={t('server.token_placeholder')}
        helperText={form.tokenFromConfig && t('server.connect.token_from_config')}
        value={form.token}
        onChange={(e) => form.setToken(e.target.value)}
        fullWidth
        size="small"
        type={showToken ? 'text' : 'password'}
        autoComplete="off"
        slotProps={{
          input: {
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  onClick={() => setShowToken((v) => !v)}
                  edge="end"
                  aria-label={t(
                    showToken ? 'common.a11y.hide_password' : 'common.a11y.show_password',
                  )}
                >
                  {showToken ? <VisibilityOffIcon /> : <VisibilityIcon />}
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
      {form.error && <Alert severity="error">{form.error}</Alert>}
      <Button
        type="submit"
        variant="contained"
        disabled={form.busy || !form.address.trim()}
        sx={{ alignSelf: 'flex-start' }}
      >
        {t(form.busy ? 'server.pairing.connecting' : 'server.pairing.connect')}
      </Button>
      <FormControlLabel
        control={
          <Switch checked={form.enabled} onChange={(e) => form.toggleEnabled(e.target.checked)} />
        }
        label={t('server.enable')}
      />
    </Box>
  );
};

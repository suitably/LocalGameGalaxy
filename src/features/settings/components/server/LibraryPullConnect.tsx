import React, { useState } from 'react';
import { Box, Button, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { RememberedHosts } from './RememberedHosts';

interface LibraryPullConnectProps {
  busy: boolean;
  onConnect: (address: string, code: string) => Promise<void>;
  onConnectRemembered: (hostId: string, address?: string) => Promise<void>;
}

/** "Copy from another device": address and one-time code of the sharing server. */
export const LibraryPullConnect: React.FC<LibraryPullConnectProps> = ({
  busy,
  onConnect,
  onConnectRemembered,
}) => {
  const { t } = useTranslation();
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const ready = address.trim() !== '' && code.trim() !== '';

  return (
    <Box
      component="form"
      onSubmit={(e: React.FormEvent) => {
        e.preventDefault();
        if (ready) void onConnect(address, code);
      }}
    >
      <Typography variant="subtitle1" fontWeight={700}>
        {t('server.library_share.take_title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('server.library_share.take_desc')}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <TextField
          size="small"
          label={t('server.library_share.address')}
          placeholder="192.168.1.20:3000"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          autoComplete="off"
          sx={{ flex: '1 1 14rem' }}
        />
        <TextField
          size="small"
          label={t('server.library_share.code')}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          slotProps={{ htmlInput: { spellCheck: false, autoCapitalize: 'none' } }}
          sx={{ flex: '1 1 14rem' }}
        />
        <Button type="submit" variant="contained" disabled={busy || !ready}>
          {t(busy ? 'server.library_share.connecting' : 'server.library_share.connect')}
        </Button>
      </Box>
      <RememberedHosts busy={busy} address={address} onConnect={onConnectRemembered} />
    </Box>
  );
};

import React, { useState } from 'react';
import { Alert, Box, Button, FormControlLabel, Switch, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { groupCode } from '../../../../lib/companion/libraryShareLogic';
import type { LibraryShareState } from './useLibraryShare';

const valueSx = { fontFamily: 'monospace', fontWeight: 700, wordBreak: 'break-all' } as const;

interface LibraryShareGiveProps {
  share: LibraryShareState;
  /** Opens the share (the card asks for the copyright note first). */
  onOpen: (remember: boolean) => void;
}

/** "Share my library": opens the share and shows address and one-time code for the other device. */
export const LibraryShareGive: React.FC<LibraryShareGiveProps> = ({ share, onOpen }) => {
  const { t } = useTranslation();
  const { status, code, minutes, busy } = share;
  const [remember, setRemember] = useState(false);
  if (!status) return null;

  return (
    <Box>
      <Typography variant="subtitle1" fontWeight={700}>
        {t('server.library_share.give_title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('server.library_share.give_desc')}
      </Typography>

      {status.active && code && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="body2">{t('server.library_share.give_enter')}</Typography>
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t('server.library_share.address')}:{' '}
            <Box component="span" sx={valueSx}>
              {status.address}
            </Box>
          </Typography>
          <Typography variant="body2">
            {t('server.library_share.code')}:{' '}
            <Box component="span" sx={valueSx}>
              {groupCode(code)}
            </Box>
          </Typography>
        </Box>
      )}
      {status.active && status.peer && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {t('server.library_share.give_joined', {
            name: status.peer.name,
            address: status.peer.address,
          })}
        </Alert>
      )}
      {status.active && !status.peer && !code && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('server.library_share.give_code_gone')}
        </Alert>
      )}
      {status.active && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('server.library_share.give_ends', { count: minutes })}
        </Typography>
      )}

      <Box sx={{ mb: 2 }}>
        <FormControlLabel
          control={<Switch checked={remember} onChange={(e) => setRemember(e.target.checked)} />}
          label={t('server.library_share.remember')}
        />
        <Typography variant="body2" color="text.secondary">
          {t(
            status.active && status.remember !== remember
              ? 'server.library_share.remember_next_code'
              : 'server.library_share.remember_desc',
          )}
        </Typography>
      </Box>

      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
        <Button
          variant={status.active ? 'outlined' : 'contained'}
          onClick={() => onOpen(remember)}
          disabled={busy}
        >
          {t(
            status.active ? 'server.library_share.give_new_code' : 'server.library_share.give_open',
          )}
        </Button>
        {status.active && (
          <Button variant="text" color="error" onClick={share.close} disabled={busy}>
            {t('server.library_share.give_stop')}
          </Button>
        )}
      </Box>
    </Box>
  );
};

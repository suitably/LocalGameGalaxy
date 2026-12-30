import React, { useState, useCallback } from 'react';
import { Box, Button, Chip, TextField, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorRoundedIcon from '@mui/icons-material/ErrorRounded';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import { useTranslation } from 'react-i18next';
import { getPushRelayUrl, setPushRelayUrl } from '../../lib/push/pushSettings';
import { settingsChipWrapSx } from '../settings/settingsStyles';

type RelayStatus = 'idle' | 'checking' | 'connected' | 'error';

/** The household's own push server, with a connection test. */
export const PushRelaySettings: React.FC = () => {
  const { t } = useTranslation();
  const [relayUrl, setRelayUrl] = useState(() => getPushRelayUrl());
  const [relayStatus, setRelayStatus] = useState<RelayStatus>('idle');
  const [relayStatusMsg, setRelayStatusMsg] = useState('');

  const handleRelayUrlChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setRelayUrl(val);
    setPushRelayUrl(val);
    setRelayStatus('idle');
  }, []);

  const testRelayConnection = useCallback(async () => {
    const cleanUrl = relayUrl.trim().replace(/\/$/, '');
    if (!cleanUrl) {
      setRelayStatus('error');
      setRelayStatusMsg(t('settings.relay_empty'));
      return;
    }

    setRelayStatus('checking');
    setRelayStatusMsg(t('settings.relay_checking'));

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const primaryUrl = cleanUrl.includes('/api/push')
        ? `${cleanUrl}/vapid-public-key`
        : `${cleanUrl}/api/push/vapid-public-key`;

      let res = await fetch(primaryUrl, { signal: controller.signal }).catch(() => null);
      if (!res || !res.ok) {
        res = await fetch(`${cleanUrl}/vapid-public-key`, { signal: controller.signal }).catch(
          () => null,
        );
      }
      clearTimeout(timeoutId);

      if (res && res.ok) {
        const data = await res.json();
        if (data.publicKey) {
          setRelayStatus('connected');
          setRelayStatusMsg(t('settings.relay_connected'));
          setPushRelayUrl(cleanUrl);
        } else {
          setRelayStatus('error');
          setRelayStatusMsg(t('settings.relay_no_vapid'));
        }
      } else if (res?.status === 503) {
        // relay without VAPID secrets and without KV: Web Push is off there
        setRelayStatus('error');
        setRelayStatusMsg(t('settings.relay_no_vapid'));
      } else if (res) {
        setRelayStatus('error');
        setRelayStatusMsg(t('settings.relay_http_error', { status: res.status }));
      } else {
        setRelayStatus('error');
        setRelayStatusMsg(t('settings.relay_failed'));
      }
    } catch {
      setRelayStatus('error');
      setRelayStatusMsg(t('settings.relay_failed'));
    }
  }, [relayUrl, t]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Typography variant="subtitle2" fontWeight={700}>
        {t('settings.relay_title')}
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {t('settings.relay_desc')}
      </Typography>
      <TextField
        size="small"
        fullWidth
        value={relayUrl}
        onChange={handleRelayUrlChange}
        placeholder="https://galaxy-push-relay.dein-name.workers.dev"
        label={t('settings.relay_url_label')}
      />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <Button
          variant="outlined"
          size="small"
          onClick={testRelayConnection}
          disabled={relayStatus === 'checking' || !relayUrl.trim()}
          startIcon={<SyncRoundedIcon />}
          sx={{ textTransform: 'none', fontWeight: 600 }}
        >
          {t('settings.relay_test')}
        </Button>
        {relayStatus === 'connected' && (
          <Chip
            icon={<CheckCircleRoundedIcon />}
            label={relayStatusMsg}
            color="success"
            size="small"
            variant="outlined"
            sx={settingsChipWrapSx}
          />
        )}
        {relayStatus === 'error' && (
          <Chip
            icon={<ErrorRoundedIcon />}
            label={relayStatusMsg}
            color="error"
            size="small"
            variant="outlined"
            sx={settingsChipWrapSx}
          />
        )}
        {relayStatus === 'checking' && (
          <Typography variant="body2" color="text.secondary">
            {relayStatusMsg}
          </Typography>
        )}
      </Box>
    </Box>
  );
};

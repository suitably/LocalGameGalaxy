import React from 'react';
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  MenuItem,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import { AutoSeparationQueue } from './AutoSeparationQueue';
import { useAutoSeparation } from './useAutoSeparation';

/**
 * "Separate new songs automatically": the switch, the device, what waits and what failed. Nothing
 * on a server without it or while no device is remembered and nothing was set up.
 */
export const AutoSeparationSection: React.FC<{ reloadKey: boolean }> = ({ reloadKey }) => {
  const { t } = useTranslation();
  const auto = useAutoSeparation(reloadKey);
  const { status, devices, busy } = auto;
  if (!status || (!status.enabled && devices.length === 0 && status.items.length === 0)) {
    return null;
  }
  const chosen = status.hostId ?? '';
  // a chosen device that cannot separate right now stays selectable
  const listed = !chosen || devices.some((device) => device.id === chosen);

  return (
    <Box sx={{ mt: 3 }}>
      <FormControlLabel
        control={
          <Switch
            checked={status.enabled}
            disabled={busy}
            onChange={(_, on) =>
              void (on ? auto.askToEnable() : auto.configure({ enabled: false }))
            }
          />
        }
        label={t('server.library_share.auto.title')}
      />
      {auto.error && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {auto.error}
        </Alert>
      )}
      {(devices.length > 1 || chosen) && (
        <TextField
          select
          fullWidth
          size="small"
          label={t('server.library_share.auto.device')}
          value={chosen}
          disabled={busy}
          onChange={(e) => void auto.configure({ hostId: e.target.value || null })}
          sx={{ mt: 1 }}
          slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
        >
          <MenuItem value="">{t('server.library_share.auto.only_one')}</MenuItem>
          {devices.map((device) => (
            <MenuItem key={device.id} value={device.id}>
              {device.name}
            </MenuItem>
          ))}
          {!listed && (
            <MenuItem value={chosen}>{t('server.library_share.auto.chosen_device')}</MenuItem>
          )}
        </TextField>
      )}
      {status.enabled && (
        <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="body2" sx={{ flex: '1 1 12rem' }}>
            {t('server.library_share.auto.waiting_count', { count: status.waiting })}
            {status.runningOn &&
              ` · ${t('server.library_share.auto.running_on', { name: status.runningOn })}`}
            {status.paused && ` · ${t('server.library_share.auto.paused')}`}
          </Typography>
          <Button
            variant="outlined"
            disabled={busy}
            onClick={() => void auto.configure({ paused: !status.paused })}
          >
            {t(`server.library_share.auto.${status.paused ? 'resume' : 'pause'}`)}
          </Button>
        </Box>
      )}
      {status.blocked && status.waiting > 0 && (
        <Alert severity="info" sx={{ mt: 1 }}>
          {t(`server.library_share.auto.blocked.${status.blocked}`)}
        </Alert>
      )}
      <AutoSeparationQueue
        items={status.items}
        busy={busy}
        onRemove={(id) => void auto.remove(id)}
        onRetry={(id) => void auto.retry(id)}
      />
      <ConfirmDialog
        open={auto.backlog !== null}
        title={t('server.library_share.auto.title')}
        message={t('server.library_share.auto.enable_text', { count: auto.backlog ?? 0 })}
        confirmText={t('server.library_share.auto.enable')}
        onConfirm={() => void auto.enable()}
        onCancel={auto.dismiss}
      />
    </Box>
  );
};

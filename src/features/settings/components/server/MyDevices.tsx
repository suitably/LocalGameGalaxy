import React from 'react';
import { FormControlLabel, Switch } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { libraryShareApi } from '../../../../lib/companion/libraryShareApi';
import { formatDate } from '../../../../lib/utils/formatDate';
import { DeviceRows } from './DeviceRows';
import { useDeviceList } from './useDeviceList';

/** "My devices": who may read this library without a code. `joinedAt` changes when one joins. */
export const MyDevices: React.FC<{ joinedAt?: number }> = ({ joinedAt }) => {
  const { t, i18n } = useTranslation();
  const { devices, error, remove, change } = useDeviceList(
    libraryShareApi.grants,
    libraryShareApi.revokeGrant,
    joinedAt,
  );
  const date = (value: number) => formatDate(value, i18n.language);

  return (
    <DeviceRows
      title={t('server.library_share.devices_title')}
      rows={devices.map((device) => ({
        id: device.id,
        name: device.name,
        details: `${t('server.library_share.added', { date: date(device.createdAt) })} · ${
          device.lastUsedAt
            ? t('server.library_share.last_used', { date: date(device.lastUsedAt) })
            : t('server.library_share.never_used')
        }`,
      }))}
      error={error}
      removeLabel={t('server.library_share.revoke')}
      confirmTitle={t('server.library_share.revoke_title')}
      confirmText={(name) => t('server.library_share.revoke_text', { name })}
      onRemove={(id) => void remove(id)}
      action={(id) => {
        const scopes = devices.find((device) => device.id === id)?.scopes;
        // an older server knows no such permission
        if (!scopes) return null;
        return (
          <FormControlLabel
            control={
              <Switch
                checked={scopes.includes('process')}
                onChange={(_, allowed) =>
                  void change(() => libraryShareApi.allowProcessing(id, allowed))
                }
              />
            }
            label={t('server.library_share.allow_processing')}
            sx={{ flexBasis: '100%', order: 1, m: 0 }}
          />
        );
      }}
    />
  );
};

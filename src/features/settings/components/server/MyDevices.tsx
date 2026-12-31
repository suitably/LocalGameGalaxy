import React, { useState } from 'react';
import { Button, FormControlLabel, Switch } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { libraryShareApi } from '../../../../lib/companion/libraryShareApi';
import { formatDate } from '../../../../lib/utils/formatDate';
import { hasPending, nextToCompare } from '../../../../lib/companion/hostLinkLogic';
import { CheckCodeDialog } from './CheckCodeDialog';
import { DeviceRows } from './DeviceRows';
import { useDeviceList } from './useDeviceList';

interface MyDevicesProps {
  /** Changes when a device joins. */
  joinedAt?: number;
  /** A share is open: a device may be added at any moment. */
  sharing?: boolean;
}

const always = () => true;

/** "My devices": who may read this library without a code, and whether it is paired. */
export const MyDevices: React.FC<MyDevicesProps> = ({ joinedAt, sharing }) => {
  const { t, i18n } = useTranslation();
  const { devices, error, remove, change } = useDeviceList(
    libraryShareApi.grants,
    libraryShareApi.revokeGrant,
    joinedAt,
    sharing ? always : hasPending,
  );
  // codes the user put off; a new pairing brings a new code
  const [later, setLater] = useState<ReadonlySet<string>>(new Set());
  const [asked, setAsked] = useState<string | null>(null);
  const compare = nextToCompare(devices, later, asked);
  const date = (value: number) => formatDate(value, i18n.language);

  return (
    <>
      <DeviceRows
        title={t('server.library_share.devices_title')}
        rows={devices.map((device) => ({
          id: device.id,
          name: device.name,
          details: `${t('server.library_share.added', { date: date(device.createdAt) })} · ${
            device.lastUsedAt
              ? t('server.library_share.last_used', { date: date(device.lastUsedAt) })
              : t('server.library_share.never_used')
          }${device.link ? ` · ${t(`server.library_share.link_${device.link.state}`)}` : ''}`,
        }))}
        error={error}
        removeLabel={t('server.library_share.revoke')}
        confirmTitle={t('server.library_share.revoke_title')}
        confirmText={(name) => t('server.library_share.revoke_text', { name })}
        onRemove={(id) => void remove(id)}
        action={(id) => {
          const { scopes, link } = devices.find((device) => device.id === id) ?? {};
          return (
            <>
              {link?.state === 'pending' && (
                <Button variant="contained" onClick={() => setAsked(link.check)}>
                  {t('server.library_share.check_compare')}
                </Button>
              )}
              {/* an older server knows no such permission */}
              {scopes && (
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
              )}
            </>
          );
        }}
      />
      {compare && (
        <CheckCodeDialog
          name={compare.name}
          code={compare.check}
          onMatch={() => {
            setLater(new Set(later).add(compare.check));
            setAsked(null);
            void change(() => libraryShareApi.confirmGrant(compare.id, compare.check));
          }}
          onMismatch={() => void remove(compare.id)}
          onLater={() => {
            setLater(new Set(later).add(compare.check));
            setAsked(null);
          }}
        />
      )}
    </>
  );
};

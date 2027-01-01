import React from 'react';
import { Button, FormControlLabel, Switch } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { libraryShareApi } from '../../../../lib/companion/libraryShareApi';
import { formatDate } from '../../../../lib/utils/formatDate';
import { hasPending } from '../../../../lib/companion/hostLinkLogic';
import { DeviceRows } from './DeviceRows';
import { useDeviceList } from './useDeviceList';

interface RememberedHostsProps {
  busy: boolean;
  /** Typed into the address field: used instead of the stored address. */
  address: string;
  /** Changes when a device turned out to be away. */
  reloadKey: number;
  onConnect: (hostId: string, address?: string) => Promise<void>;
  /** Pairing again is a new code with "Remember this device": leads to the code field. */
  onPairAgain: () => void;
}

/** Devices that remember this one: connect without a code, or forget them here. */
export const RememberedHosts: React.FC<RememberedHostsProps> = (props) => {
  const { busy, address, reloadKey, onConnect, onPairAgain } = props;
  const { t, i18n } = useTranslation();
  const { devices, error, remove, change } = useDeviceList(
    libraryShareApi.hosts,
    libraryShareApi.forgetHost,
    reloadKey,
    hasPending,
  );
  const date = (value: number) => formatDate(value, i18n.language);

  return (
    <DeviceRows
      title={t('server.library_share.hosts_title')}
      rows={devices.map((host) => ({
        id: host.id,
        name: host.name,
        details: `${host.url} · ${t('server.library_share.last_used', {
          date: date(host.lastUsedAt),
        })}${host.link ? ` · ${t(`server.library_share.link_${host.link.state}`)}` : ''}${
          host.away ? ` · ${t('server.library_share.away')}` : ''
        }`,
      }))}
      error={error}
      action={(id) => {
        const { showSongs: show, link } = devices.find((host) => host.id === id) ?? {};
        return (
          <>
            {link?.state === 'none' ? (
              <Button variant="contained" onClick={onPairAgain}>
                {t('server.library_share.pair_again')}
              </Button>
            ) : link?.state === 'pending' ? null : (
              <Button
                variant="outlined"
                disabled={busy}
                onClick={() => void onConnect(id, address)}
              >
                {t('server.library_share.connect')}
              </Button>
            )}
            {show !== undefined && (
              <FormControlLabel
                control={
                  <Switch
                    checked={show}
                    onChange={(_, on) => void change(() => libraryShareApi.showSongs(id, on))}
                  />
                }
                label={t('server.library_share.show_songs')}
                sx={{ flexBasis: '100%', order: 1, m: 0 }}
              />
            )}
          </>
        );
      }}
      removeLabel={t('server.library_share.forget')}
      confirmTitle={t('server.library_share.forget_title')}
      confirmText={(name) => t('server.library_share.forget_text', { name })}
      onRemove={(id) => void remove(id)}
    />
  );
};

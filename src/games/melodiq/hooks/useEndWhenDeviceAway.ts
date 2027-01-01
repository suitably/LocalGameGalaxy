import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { useRemoteStatus } from './remoteLibraryStore';

/** Ends the running song of another device when that device is gone, and says why. */
export function useEndWhenDeviceAway(
  origin: { hostId: string; name: string } | undefined,
  end: () => void,
): void {
  const { t } = useTranslation();
  const notify = useNotify();
  const status = useRemoteStatus();
  const away =
    !!origin && !!status?.devices.some((d) => d.hostId === origin.hostId && d.state === 'away');
  const ended = useRef(false);
  const latest = useRef({ end, name: origin?.name });
  useEffect(() => {
    latest.current = { end, name: origin?.name };
  });

  useEffect(() => {
    if (!away || ended.current) return;
    ended.current = true;
    notify(t('melodiq.remote_library.song_ended', { name: latest.current.name }), 'warning');
    latest.current.end();
  }, [away, notify, t]);
}

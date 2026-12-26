/**
 * One warning per session when this device cannot store something [ID: HOOK-STORAGE-WARNING]
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../hooks/notifyContextCore';
import { hasStorageWriteFailed, onStorageWriteFailure } from '../../lib/storageWriteFailure';

/**
 * The warning stays until it is closed: during a game a toast of a few seconds is easily missed. On
 * a big screen (`onScreen`) it goes away by itself, because nobody there can close it.
 */
export function useStorageWarning(onScreen: boolean): void {
  const failed = useSyncExternalStore(onStorageWriteFailure, hasStorageWriteFailed);
  const notify = useNotify();
  // the texts load after the first render; without them the toast would show its key
  const { t, ready } = useTranslation();
  const told = useRef(false);

  useEffect(() => {
    if (!failed || !ready || told.current) return;
    told.current = true;
    notify(t('common.storageWriteFailed'), 'warning', undefined, { untilClosed: !onScreen });
  }, [failed, notify, onScreen, ready, t]);
}

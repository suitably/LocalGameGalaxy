/**
 * One warning per session when this device cannot store something [ID: HOOK-STORAGE-WARNING]
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../hooks/notifyContextCore';
import { hasStorageWriteFailed, onStorageWriteFailure } from '../../lib/storageWriteFailure';

export function useStorageWarning(): void {
  const failed = useSyncExternalStore(onStorageWriteFailure, hasStorageWriteFailed);
  const notify = useNotify();
  // the texts load after the first render; without them the toast would show its key
  const { t, ready } = useTranslation();
  const told = useRef(false);

  useEffect(() => {
    if (!failed || !ready || told.current) return;
    told.current = true;
    notify(t('common.storageWriteFailed'), 'warning');
  }, [failed, notify, ready, t]);
}

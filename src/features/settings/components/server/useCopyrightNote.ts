import { useCallback, useState } from 'react';
import { STORAGE_KEYS, storage } from '../../../../lib/storage';

export interface CopyrightNote {
  /** The note is waiting for an answer. */
  open: boolean;
  /** Runs `action` at once when the note was confirmed before, else after it is confirmed now. */
  guard: (action: () => void) => void;
  confirm: () => void;
  cancel: () => void;
}

/**
 * The copyright note of library sharing, shown once per device (ADR-0015 decision 4): sharing
 * recordings is the user's responsibility. Confirming is remembered; cancelling is not.
 */
export function useCopyrightNote(): CopyrightNote {
  const [pending, setPending] = useState<(() => void) | null>(null);

  const guard = useCallback((action: () => void) => {
    if (storage.get(STORAGE_KEYS.LIBRARY_SHARE_NOTE_SEEN) === '1') action();
    else setPending(() => action);
  }, []);

  const confirm = useCallback(() => {
    storage.set(STORAGE_KEYS.LIBRARY_SHARE_NOTE_SEEN, '1');
    pending?.();
    setPending(null);
  }, [pending]);

  const cancel = useCallback(() => setPending(null), []);

  return { open: pending !== null, guard, confirm, cancel };
}

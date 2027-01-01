import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../../lib/companion/companionErrorText';
import { libraryShareApi, type PullManifestItem } from '../../../../lib/companion/libraryShareApi';

/** Only a `ready` list may be called empty. */
export type PullListState =
  { status: 'loading' } | { status: 'ready' } | { status: 'failed'; message: string };

interface PullItems {
  items: PullManifestItem[];
  list: PullListState;
  /** Forgets the items; an answer still on its way is ignored. */
  clear: () => void;
  /** Reads the list; a failure keeps the items read before. */
  load: () => Promise<void>;
  fail: (error: unknown) => void;
}

/** What the other server shares, and whether that list could be read. */
export function usePullItems(): PullItems {
  const { t } = useTranslation();
  const [items, setItems] = useState<PullManifestItem[]>([]);
  const [list, setList] = useState<PullListState>({ status: 'loading' });
  const newest = useRef(0);

  const clear = useCallback(() => {
    newest.current += 1;
    setItems([]);
    setList({ status: 'loading' });
  }, []);

  const fail = useCallback(
    (error: unknown) => setList({ status: 'failed', message: companionErrorText(t, error) }),
    [t],
  );

  const load = useCallback(async () => {
    const request = ++newest.current;
    setList({ status: 'loading' });
    try {
      const next = await libraryShareApi.manifest();
      if (request !== newest.current) return;
      setItems(next);
      setList({ status: 'ready' });
    } catch (e: unknown) {
      if (request === newest.current) fail(e);
    }
  }, [fail]);

  return { items, list, clear, load, fail };
}

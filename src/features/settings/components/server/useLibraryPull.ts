import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../../lib/companion/companionErrorText';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  libraryShareApi,
  type PullManifestItem,
  type PullStatus,
} from '../../../../lib/companion/libraryShareApi';
import {
  itemKey,
  normalizeCode,
  selectionOf,
  toggleAll,
  toggleKey,
} from '../../../../lib/companion/libraryShareLogic';

const POLL_MS = 1000;

export interface LibraryPullState {
  status: PullStatus | null;
  items: PullManifestItem[];
  selected: ReadonlySet<string>;
  selection: { items: PullManifestItem[]; bytes: number };
  busy: boolean;
  error: string | null;
  /** Grows when a remembered device turned out to be away, so that its list is read again. */
  awayCount: number;
  connect: (address: string, code: string, remember: boolean) => Promise<void>;
  connectRemembered: (hostId: string, address?: string) => Promise<void>;
  disconnect: () => Promise<void>;
  toggle: (item: PullManifestItem) => void;
  toggleListed: (listed: PullManifestItem[]) => void;
  start: () => Promise<void>;
  cancel: () => Promise<void>;
}

/** The taking side: connect to another server's share, choose items, copy and watch progress. */
export function useLibraryPull(): LibraryPullState {
  const { t } = useTranslation();
  const [status, setStatus] = useState<PullStatus | null>(null);
  const [items, setItems] = useState<PullManifestItem[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [awayCount, setAwayCount] = useState(0);

  const loadItems = useCallback(async () => {
    try {
      setItems(await libraryShareApi.manifest());
    } catch (e: unknown) {
      setItems([]);
      setError(companionErrorText(t, e));
    }
  }, [t]);

  // a connection or a running copy survives leaving the page: the server holds both
  useEffect(() => {
    let cancelled = false;
    void libraryShareApi
      .pullStatus()
      .then((current) => {
        if (cancelled) return;
        setStatus(current);
        if (current.connected) void loadItems();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [loadItems]);

  const running = status?.running === true;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      void libraryShareApi
        .pullStatus()
        .then((current) => {
          setStatus(current);
          // the list says which folders exist now
          if (!current.running && current.connected) void loadItems();
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [running, loadItems]);

  const run = useCallback(
    async (work: () => Promise<PullStatus>) => {
      setBusy(true);
      setError(null);
      try {
        setStatus(await work());
      } catch (e: unknown) {
        setError(companionErrorText(t, e));
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  const connectWith = useCallback(
    (request: () => Promise<PullStatus>) =>
      run(async () => {
        const next = await request();
        // the device is away: its row says so, nothing else changes
        if (next.away) {
          setAwayCount((count) => count + 1);
          return next;
        }
        setSelected(new Set());
        await loadItems();
        return next;
      }),
    [run, loadItems],
  );
  const connect = useCallback(
    (address: string, code: string, remember: boolean) =>
      connectWith(async () => {
        const next = await libraryShareApi.connect(address.trim(), normalizeCode(code), remember);
        if (next.clash) setError(t('server.library_share.clash'));
        return next;
      }),
    [connectWith, t],
  );
  const connectRemembered = useCallback(
    (hostId: string, address?: string) =>
      connectWith(() => libraryShareApi.connectRemembered(hostId, address?.trim() || undefined)),
    [connectWith],
  );

  const disconnect = useCallback(
    () =>
      run(async () => {
        const next = await libraryShareApi.disconnect();
        setItems([]);
        setSelected(new Set());
        return next;
      }),
    [run],
  );

  const selection = useMemo(() => selectionOf(items, selected), [items, selected]);
  const toggle = useCallback(
    (item: PullManifestItem) => setSelected((current) => toggleKey(current, itemKey(item))),
    [],
  );
  const toggleListed = useCallback(
    (listed: PullManifestItem[]) => setSelected((current) => toggleAll(current, listed)),
    [],
  );
  const start = useCallback(
    () => run(() => libraryShareApi.start(selection.items.map(({ kind, id }) => ({ kind, id })))),
    [run, selection],
  );
  const cancel = useCallback(() => run(() => libraryShareApi.cancel()), [run]);

  return {
    status,
    items,
    selected,
    selection,
    busy,
    error,
    awayCount,
    connect,
    connectRemembered,
    disconnect,
    toggle,
    toggleListed,
    start,
    cancel,
  };
}

import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../../lib/companion/companionErrorText';
import { CompanionRequestError } from '../../../../lib/companion/companionRequest';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  libraryShareApi,
  type PullManifestItem,
  type PullRequest,
  type PullStatus,
} from '../../../../lib/companion/libraryShareApi';
import {
  itemKey,
  normalizeCode,
  selectionOf,
  toggleAll,
  toggleKey,
} from '../../../../lib/companion/libraryShareLogic';
import { usePullItems, type PullListState } from './usePullItems';

const POLL_MS = 1000;

/** The other server closed the share or was restarted; this server notices only its expiry. */
const isShareEnded = (error: unknown): boolean =>
  error instanceof CompanionRequestError && error.code === 'share_refused';

export interface LibraryPullState {
  status: PullStatus | null;
  items: PullManifestItem[];
  /** Whether `items` is what the other server shares now. */
  list: PullListState;
  /** Asks again for a list that could not be read. */
  reload: () => Promise<void>;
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
  /** Fetches tracks or lyrics of songs that are here already. */
  startRequests: (requests: PullRequest[]) => Promise<void>;
  cancel: () => Promise<void>;
}

/** The taking side: connect to another server's share, choose items, copy and watch progress. */
export function useLibraryPull(): LibraryPullState {
  const { t } = useTranslation();
  const [status, setStatus] = useState<PullStatus | null>(null);
  const { items, list, clear: clearItems, load: loadItems, fail: failItems } = usePullItems();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [awayCount, setAwayCount] = useState(0);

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
        clearItems();
        await loadItems();
        return next;
      }),
    [run, clearItems, loadItems],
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
        clearItems();
        setSelected(new Set());
        return next;
      }),
    [run, clearItems],
  );

  // the share may have ended since: then the page asks for a new code instead
  const reload = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const current = await libraryShareApi.pullStatus();
      setStatus(current);
      const failure = current.connected ? await loadItems() : undefined;
      if (isShareEnded(failure) && !current.running) {
        setStatus(await libraryShareApi.disconnect());
        setError(companionErrorText(t, failure));
      }
    } catch (e: unknown) {
      failItems(e);
    } finally {
      setBusy(false);
    }
  }, [t, loadItems, failItems]);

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
  const startRequests = useCallback(
    (requests: PullRequest[]) => run(() => libraryShareApi.start(requests)),
    [run],
  );
  const cancel = useCallback(() => run(() => libraryShareApi.cancel()), [run]);

  return {
    status,
    items,
    list,
    reload,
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
    startRequests,
    cancel,
  };
}

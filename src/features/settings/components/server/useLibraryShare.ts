import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../../lib/companion/companionErrorText';
import { useCallback, useEffect, useState } from 'react';
import {
  libraryShareApi,
  type ShareOpened,
  type ShareStatus,
} from '../../../../lib/companion/libraryShareApi';
import { minutesLeft } from '../../../../lib/companion/libraryShareLogic';

const POLL_MS = 4000;

export interface LibraryShareState {
  status: ShareStatus | null;
  /** The code of the share opened in this session; the server does not show it again. */
  code: string | null;
  /** Whole minutes until the share ends, as of the last status read. */
  minutes: number;
  busy: boolean;
  error: string | null;
  /** `remember`: the device that joins keeps its access ("My devices"). */
  open: (remember: boolean) => Promise<void>;
  close: () => Promise<void>;
}

/** The giving side: open and close this server's share and watch whether a device joined. */
export function useLibraryShare(): LibraryShareState {
  const { t } = useTranslation();
  const [status, setStatus] = useState<ShareStatus | null>(null);
  const [opened, setOpened] = useState<ShareOpened | null>(null);
  const [minutes, setMinutes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((next: ShareStatus | null) => {
    setStatus(next);
    setMinutes(next?.expiresAt ? minutesLeft(next.expiresAt, Date.now()) : 0);
  }, []);

  // null: an older server without share routes, or no management rights; the card stays hidden
  const load = useCallback(
    () => libraryShareApi.shareStatus().then(apply, () => apply(null)),
    [apply],
  );

  const active = status?.active === true;
  useEffect(() => {
    void load();
    if (!active) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [active, load]);

  const run = useCallback(
    async (work: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      try {
        await work();
        await load();
      } catch (e: unknown) {
        setError(companionErrorText(t, e));
      } finally {
        setBusy(false);
      }
    },
    [load, t],
  );

  const open = useCallback(
    (remember: boolean) => run(async () => setOpened(await libraryShareApi.openShare(remember))),
    [run],
  );
  const close = useCallback(
    () =>
      run(async () => {
        await libraryShareApi.closeShare();
        setOpened(null);
      }),
    [run],
  );

  const code = status?.active && status.codePending ? (opened?.code ?? null) : null;
  return { status, code, minutes, busy, error, open, close };
}

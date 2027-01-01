import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { companionConnection } from '../../../lib/companion/companionSettings';
import {
  remoteSeparationApi,
  type RemoteSeparationHost,
  type RemoteSeparationTask,
} from '../../../lib/companion/remoteSeparationApi';
import { remoteSeparationView } from '../logic/remoteSeparation';

const POLL_MS = 3000;

/**
 * Separation of one song on another device: which devices take it, the state of a request and
 * the two actions. `view` is null while unknown, without a server, and for a server or key that
 * cannot ask. `onDone` runs when an open request of this song ends with its stems; `finished` is
 * that request, so that the menu, which still holds the song without stems, does not offer it again.
 */
export function useRemoteSeparation(songId: string, onDone: () => void) {
  const { t } = useTranslation();
  const [hosts, setHosts] = useState<RemoteSeparationHost[] | null>(null);
  const [tasks, setTasks] = useState<RemoteSeparationTask[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<RemoteSeparationTask | null>(null);

  useEffect(() => {
    if (!companionConnection()) return;
    let cancelled = false;
    void Promise.all([remoteSeparationApi.hosts(), remoteSeparationApi.tasks()]).then(
      ([found, list]) => {
        if (cancelled) return;
        setTasks(list);
        setHosts(found);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const view = hosts && remoteSeparationView(songId, hosts, tasks);
  const open = view?.kind === 'open';

  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      void remoteSeparationApi.tasks().then(
        (list) => {
          setTasks(list);
          const done = list.find((task) => task.songId === songId && task.state === 'done');
          if (!done) return;
          setFinished(done);
          onDone();
        },
        () => undefined,
      );
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [open, songId, onDone]);

  const run = useCallback(
    async (action: () => Promise<RemoteSeparationTask>) => {
      setError(null);
      try {
        const task = await action();
        setTasks((list) => [...list.filter((x) => x.songId !== task.songId), task]);
      } catch (e: unknown) {
        setError(companionErrorText(t, e));
      }
    },
    [t],
  );

  return {
    view,
    finished,
    error,
    start: (hostId: string) => run(() => remoteSeparationApi.start(songId, hostId)),
    cancel: () => run(() => remoteSeparationApi.cancel(songId)),
  };
}

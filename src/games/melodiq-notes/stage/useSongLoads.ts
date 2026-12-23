import { useCallback, useRef, useState } from 'react';

/** `superseded`: another song or a recording was chosen while this one was loading. */
export type LoadOutcome = 'shown' | 'failed' | 'superseded';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Loads for the stage, of which only the last one started counts (#1301): `run` hands its task a
 * check to make after every wait, and drops the error of a load that is no longer wanted.
 */
export function useSongLoads() {
  // counts up when a load starts, not when its song shows
  const latest = useRef(0);
  const [loadingTitle, setLoadingTitle] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (
      title: string,
      task: (isWanted: () => boolean) => Promise<void>,
    ): Promise<LoadOutcome> => {
      const load = ++latest.current;
      const isWanted = () => load === latest.current;
      setLoadingTitle(title);
      setError(null);
      try {
        await task(isWanted);
        return isWanted() ? 'shown' : 'superseded';
      } catch (e) {
        if (!isWanted()) return 'superseded';
        setError(errorText(e));
        return 'failed';
      } finally {
        if (isWanted()) setLoadingTitle(null);
      }
    },
    [],
  );

  /** The user went on with the song on stage: a song still loading must not replace it. */
  const drop = useCallback(() => {
    latest.current++;
    setLoadingTitle(null);
  }, []);

  /** Nothing was chosen yet, so the song of the last visit may still come. */
  const isUntouched = useCallback(() => latest.current === 0, []);

  return { run, drop, isUntouched, loadingTitle, error, setError };
}

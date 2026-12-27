import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../lib/companion/companionErrorText';

/** `superseded`: another song or a recording was chosen while this one was loading. */
export type LoadOutcome = 'shown' | 'failed' | 'superseded';

/**
 * Loads for the stage, of which only the last one started counts (#1301): `run` hands its task a
 * check to make after every wait, and drops the error of a load that is no longer wanted.
 */
export function useSongLoads() {
  const { t } = useTranslation();
  // counts up when a load starts, not when its song shows
  const latest = useRef(0);
  const [loadingTitle, setLoadingTitle] = useState<string | null>(null);
  // as thrown, not as text: a `run` that changed with the language would resume the last song again
  const [failure, setFailure] = useState<unknown>(null);

  const run = useCallback(
    async (
      title: string,
      task: (isWanted: () => boolean) => Promise<void>,
    ): Promise<LoadOutcome> => {
      const load = ++latest.current;
      const isWanted = () => load === latest.current;
      setLoadingTitle(title);
      setFailure(null);
      try {
        await task(isWanted);
        return isWanted() ? 'shown' : 'superseded';
      } catch (e) {
        if (!isWanted()) return 'superseded';
        setFailure(e);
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

  const error = failure === null ? null : companionErrorText(t, failure);

  return { run, drop, isUntouched, loadingTitle, error, setFailure };
}

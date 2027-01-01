/**
 * Saving files from a button or a link, with a message when it fails [ID: HOOK-SAVE-FILE]
 */
import { useCallback, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../lib/companion/companionErrorText';
import { fetchBlobAt } from '../lib/companion/songScoresApi';
import { lacksDownloads, saveFile, saveTextFile } from '../lib/saveFile';
import { useNotify } from './notifyContextCore';
import { useUnmountSignal } from './useUnmountSignal';

/** `saveTextFile` that tells the user when it fails. True once the file is saved. */
export function useSaveTextFile(): typeof saveTextFile {
  const { t } = useTranslation();
  const notify = useNotify();
  return useCallback(
    async (...file) => {
      try {
        return await saveTextFile(...file);
      } catch {
        notify(t('common.fileNotSaved'), 'error');
        return false;
      }
    },
    [notify, t],
  );
}

/**
 * A link that downloads a file of the companion server. Where links cannot download, a tap loads
 * the file and saves it as `name`; `isLoading` until Android asks for the place. Leaving the page
 * or dialog before that stops it.
 */
export function useFileLink(href: string, name: string) {
  const { t } = useTranslation();
  const notify = useNotify();
  const mounted = useUnmountSignal();
  const [isLoading, setIsLoading] = useState(false);

  const save = async () => {
    const signal = mounted();
    let isLoaded = false;
    setIsLoading(true);
    try {
      const file = await fetchBlobAt(href, signal);
      if (signal?.aborted) return;
      isLoaded = true;
      setIsLoading(false);
      await saveFile(name, file);
    } catch (e) {
      // Leaving stops the loading, not the writing: an incomplete file always gets its message
      if (isLoaded || !signal?.aborted)
        notify(companionErrorText(t, e, t('common.fileNotSaved')), 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const onClick = (event: MouseEvent) => {
    if (!lacksDownloads()) return;
    event.preventDefault();
    if (!isLoading) void save();
  };
  return { link: { href, onClick }, isLoading };
}

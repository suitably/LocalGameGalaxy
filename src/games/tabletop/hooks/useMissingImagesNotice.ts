/**
 * Says which images are missing in what was stored on the server or exported as a file [ID: HOOK-TABLETOP-MISSING-IMAGES]
 *
 * A toast, because the save dialog closes after a save; it stays until closed (#2268).
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import type { MissingImages } from '../logic/tabletopServerApi';

const NAMES_SHOWN = 3;
const TEXT = {
  server: 'games.tabletop.images_missing',
  file: 'games.tabletop.export_images_missing',
} as const;

export function useMissingImagesNotice() {
  const { t } = useTranslation();
  const notify = useNotify();
  return useCallback(
    ({ missingImages }: MissingImages, target: keyof typeof TEXT = 'server') => {
      if (missingImages.length === 0) return;
      const text = t(TEXT[target], { count: missingImages.length });
      const named = missingImages.filter(Boolean);
      const shown = named.slice(0, NAMES_SHOWN).join(', ');
      const names = named.length > NAMES_SHOWN ? `${shown}, …` : shown;
      notify(names ? `${text} (${names})` : text, 'warning', undefined, { untilClosed: true });
    },
    [t, notify],
  );
}

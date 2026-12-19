/**
 * Share a result via the Web Share API, falling back to the clipboard [ID: HOOK-SHARE-OR-COPY]
 *
 * `copied` is true for a moment after the clipboard fallback was used.
 */
import { useCallback } from 'react';
import { COPIED_FEEDBACK_MS, useCopyToClipboard } from '../../hooks/useCopyToClipboard';

export { COPIED_FEEDBACK_MS };

export function useShareOrCopy() {
  const { copied, copy } = useCopyToClipboard();

  const share = useCallback(
    async (title: string, text: string) => {
      if (navigator.share) {
        try {
          await navigator.share({ title, text });
          return;
        } catch {
          // Cancelled or unsupported payload: fall back to the clipboard
        }
      }
      await copy(text);
    },
    [copy],
  );

  return { copied, share };
}

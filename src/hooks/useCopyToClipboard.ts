/**
 * Copy text to the clipboard with short-lived "copied" feedback [ID: HOOK-COPY-TO-CLIPBOARD]
 *
 * `copy` resolves to false (never throws) when the clipboard is unavailable (insecure context)
 * or the write is rejected. The reset timer is cleared on unmount and on every re-copy.
 */
import { useEffect, useMemo, useState } from 'react';

export const COPIED_FEEDBACK_MS = 2500;

/** Writes text to the clipboard; false on failure or when the Clipboard API is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Framework-free core of the hook: copy, report `copied` changes, own the reset timer. */
export function createCopyController(onCopiedChange: (copied: boolean) => void, resetMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return {
    async copy(text: string): Promise<boolean> {
      const ok = await copyText(text);
      if (!ok) return false;
      onCopiedChange(true);
      clear();
      timer = setTimeout(() => {
        timer = null;
        onCopiedChange(false);
      }, resetMs);
      return true;
    },
    dispose: clear,
  };
}

export function useCopyToClipboard(resetMs: number = COPIED_FEEDBACK_MS) {
  const [copied, setCopied] = useState(false);
  const controller = useMemo(() => createCopyController(setCopied, resetMs), [resetMs]);
  useEffect(() => controller.dispose, [controller]);
  return { copied, copy: controller.copy };
}

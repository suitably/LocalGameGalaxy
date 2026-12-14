/** `timeupdate` comes every ~250 ms: a position older than this is not carried forward. */
const MAX_POS_EXTRAPOLATION_SEC = 0.3;

/**
 * Where a source/mode switch resumes. The old source plays on until the new one is ready (a VBR
 * MP3 is decoded first, which takes seconds): resume where it is now, not where it was when the
 * mode changed. Without a last known position the position snapshotted at the mode change is used.
 */
export function resolveResumeTime(
  lastPos: number,
  lastPosAtMs: number,
  nowMs: number,
  shouldPlay: boolean,
  pendingTime: number | null | undefined,
): number | null {
  const sinceLastPos = shouldPlay
    ? Math.min(MAX_POS_EXTRAPOLATION_SEC, (nowMs - lastPosAtMs) / 1000)
    : 0;
  return lastPos > 0 ? lastPos + sinceLastPos : (pendingTime ?? null);
}

/** Resolves once the element can play (`readyState >= 2`, or `canplay`), or after `timeoutMs`. */
export function waitForCanPlay(el: HTMLMediaElement, timeoutMs: number): Promise<void> {
  if (el.readyState >= 2) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const handler = () => {
      el.removeEventListener('canplay', handler);
      resolve();
    };
    el.addEventListener('canplay', handler, { once: true });
    setTimeout(resolve, timeoutMs);
  });
}

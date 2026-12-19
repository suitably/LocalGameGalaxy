/**
 * Haptic feedback via the Vibration API. No-op where the platform has no
 * `navigator.vibrate` (desktop, iOS Safari); some browsers throw without user
 * activation, so the call is guarded as well.
 */
export function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Blocked by the browser (e.g. no user activation yet): haptics are optional.
  }
}

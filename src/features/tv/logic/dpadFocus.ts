/**
 * D-pad focus on the TV start screen [ID: LOGIC-TV-DPAD-FOCUS]
 *
 * The remote's arrow keys reach the WebView as `ArrowLeft/Right/Up/Down`. The start screen has
 * one row of buttons, so every arrow moves along that row (Left/Up back, Right/Down on) and stops
 * at both ends.
 */

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** Index of the control `key` moves the focus to, or null when the key is no arrow key. */
export function nextFocusIndex(current: number, count: number, key: string): number | null {
  const step = STEPS[key];
  if (step === undefined || count === 0) return null;
  if (current < 0) return 0;
  return Math.min(count - 1, Math.max(0, current + step));
}

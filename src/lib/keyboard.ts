/**
 * Whether a key press belongs to a page-wide shortcut [ID: LIB-KEYBOARD]
 *
 * Games and the table listen on `window`; these guards keep them from taking keys that are meant
 * for a field, a dialog, the browser or the focused button.
 */
import { findOpenModal } from './backNavigation';

const FIELDS = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const ACTIVATABLE = 'button, a[href], [role="button"]';

const targetOf = (e: KeyboardEvent) => (e.target instanceof Element ? e.target : null);

/** For shortcuts with a modifier (undo): nothing typed into a field or behind an open dialog. */
export function isPageKey(e: KeyboardEvent): boolean {
  return !e.defaultPrevented && !targetOf(e)?.closest(FIELDS) && !findOpenModal();
}

/**
 * For plain keys: also leaves Ctrl/Cmd/Alt combinations to the browser, and Enter and Space to the
 * focused button or link.
 */
export function isGameKey(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || !isPageKey(e)) return false;
  return !((e.key === 'Enter' || e.key === ' ') && targetOf(e)?.closest(ACTIVATABLE));
}

/**
 * `onMouseDown` of an on-screen key: a click or tap leaves no button focused, so that Enter on the
 * physical keyboard still submits. Tab can still reach the key.
 */
export function keepFocusOff(e: { preventDefault: () => void }): void {
  e.preventDefault();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

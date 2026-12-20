/**
 * Android back button (Capacitor) decision and modal closing, used by the listener in `App.tsx`.
 * Back does what the header arrow does: registered handlers first, then the header home action,
 * then the arrow's default (settings return / hub); on the hub it exits the app.
 */

export type BackAction = 'close-modal' | 'handled' | 'home-action' | 'header-default' | 'exit-app';

export interface BackInput {
  modalOpen: boolean;
  /** Runs the registered back handlers (newest first); `true` when one handled the press. */
  runHandlers: () => boolean;
  homeActionPresent: boolean;
  pathname: string;
}

/** Decides what a back press does. `runHandlers` only runs when no modal is open. */
export function resolveBackAction(input: BackInput): BackAction {
  if (input.modalOpen) return 'close-modal';
  if (input.runHandlers()) return 'handled';
  if (input.homeActionPresent) return 'home-action';
  if (input.pathname === '/') return 'exit-app';
  return 'header-default';
}

const OPEN_MODAL_SELECTOR = 'dialog[open], .MuiModal-root:not([aria-hidden="true"])';

/** The topmost open modal (MUI Dialog, Menu, Drawer, Popover or native dialog), if any. */
export function findOpenModal(doc: Document = document): HTMLElement | null {
  const all = doc.querySelectorAll<HTMLElement>(OPEN_MODAL_SELECTOR);
  return all.length > 0 ? all[all.length - 1] : null;
}

/**
 * Sends Escape to the topmost open modal so MUI closes it through its own `onClose`. Modals with
 * `disableEscapeKeyDown` stay open. Returns `true` when a modal was found.
 */
export function closeTopModal(doc: Document = document): boolean {
  const modal = findOpenModal(doc);
  if (!modal) return false;
  const active = doc.activeElement;
  const target = active instanceof HTMLElement && modal.contains(active) ? active : modal;
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      keyCode: 27,
      bubbles: true,
      cancelable: true,
    }),
  );
  return true;
}

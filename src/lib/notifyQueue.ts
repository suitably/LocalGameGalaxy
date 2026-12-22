/**
 * Queue of the app's toasts [ID: LIB-NOTIFY-QUEUE]. The head is on screen, the rest wait.
 */
export type NoticeSeverity = 'info' | 'success' | 'warning' | 'error';

export interface Notice {
  id: number;
  message: string;
  severity: NoticeSeverity;
}

/** How long a toast stays on screen. */
export const NOTICE_MS = 5_000;
/** Shorter while others wait, so the queue does not lag behind what happens. */
export const NOTICE_BUSY_MS = 2_000;
/**
 * Appends a notice. One that is already shown or waiting is not added twice; none is ever
 * dropped, a burst only shortens each toast (`noticeDuration`).
 */
export function enqueueNotice(queue: readonly Notice[], notice: Notice): readonly Notice[] {
  if (queue.some((n) => n.message === notice.message && n.severity === notice.severity)) {
    return queue;
  }
  return [...queue, notice];
}

/** Duration of the toast on screen. */
export const noticeDuration = (queue: readonly Notice[]): number =>
  queue.length > 1 ? NOTICE_BUSY_MS : NOTICE_MS;

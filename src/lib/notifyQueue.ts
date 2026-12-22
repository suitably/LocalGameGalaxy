/**
 * Queue of the app's toasts [ID: LIB-NOTIFY-QUEUE]. The head is on screen, the rest wait.
 */
export type NoticeSeverity = 'info' | 'success' | 'warning' | 'error';

export interface Notice {
  id: number;
  message: string;
  severity: NoticeSeverity;
  /** Set on the "+N more" notice: the notices it stands for. Its `message` is empty. */
  folded?: readonly string[];
}

/** How long a toast stays on screen. */
export const NOTICE_MS = 5_000;
/** Shorter while others wait, so the queue does not lag behind what happens. */
export const NOTICE_BUSY_MS = 2_000;
/** Waiting info and success notices; later ones are only counted. */
export const NOTICE_WAITING_LIMIT = 3;

const isUrgent = (n: Notice) => n.severity === 'warning' || n.severity === 'error';
const keyOf = (n: Notice) => `${n.severity}:${n.message}`;

/**
 * Adds a notice behind the shown one (the head). One that is already shown, waiting or counted is
 * not added twice. Warnings and errors go before every waiting info and success notice. Of those,
 * only `NOTICE_WAITING_LIMIT` wait; the rest are counted in one last "+N more" notice.
 */
export function enqueueNotice(queue: readonly Notice[], notice: Notice): readonly Notice[] {
  const key = keyOf(notice);
  if (queue.some((n) => (n.folded ? n.folded.includes(key) : keyOf(n) === key))) return queue;
  const [head, ...waiting] = queue;
  if (!head) return [notice];
  if (isUrgent(notice)) {
    const urgent = waiting.filter(isUrgent);
    return [head, ...urgent, notice, ...waiting.filter((n) => !isUrgent(n))];
  }
  const more = waiting.find((n) => n.folded);
  if (more) {
    return queue.map((n) => (n === more ? { ...more, folded: [...more.folded!, key] } : n));
  }
  if (waiting.filter((n) => !isUrgent(n)).length < NOTICE_WAITING_LIMIT) return [...queue, notice];
  return [...queue, { id: notice.id, message: '', severity: 'info', folded: [key] }];
}

/** Duration of the toast on screen; a warning or error always gets the full time. */
export const noticeDuration = (queue: readonly Notice[]): number =>
  queue.length > 1 && !isUrgent(queue[0]) ? NOTICE_BUSY_MS : NOTICE_MS;

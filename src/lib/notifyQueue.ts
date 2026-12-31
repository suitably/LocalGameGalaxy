/**
 * Queue of the app's toasts [ID: LIB-NOTIFY-QUEUE]. The head is on screen, the rest wait.
 */
export type NoticeSeverity = 'info' | 'success' | 'warning' | 'error';

/** The one button of a toast; it closes the toast. */
export interface NoticeAction {
  label: string;
  onClick: () => void;
}

export interface Notice {
  id: number;
  message: string;
  severity: NoticeSeverity;
  action?: NoticeAction;
  /** Set on the "+N more" notice: the notices it stands for. Its `message` is empty. */
  folded?: readonly string[];
  /** Stays until the user closes it. It waits behind every other notice, so it holds none up. */
  untilClosed?: boolean;
  /** Runs when the user closes it or its time is over. */
  onClosed?: () => void;
  /** Set on an `untilClosed` notice that made way for another one: it was announced already. */
  seen?: boolean;
  /** Set while it leaves the screen. */
  closing?: boolean;
}

/** How long a toast stays on screen. */
export const NOTICE_MS = 5_000;
/** Shorter while others wait, so the queue does not lag behind what happens. */
export const NOTICE_BUSY_MS = 2_000;
/** Longer with a button: read, decide, reach for it. */
export const NOTICE_ACTION_MS = 10_000;
/** Waiting info and success notices; later ones are only counted. */
export const NOTICE_WAITING_LIMIT = 3;

const isUrgent = (n: Notice) => n.severity === 'warning' || n.severity === 'error';
const staysOpen = (n: Notice) => !!n.untilClosed && !n.closing;
const keyOf = (n: Notice) => `${n.severity}:${n.message}`;

/**
 * Adds a notice behind the shown one (the head). One that is already shown, waiting or counted is
 * not added twice, unless it is leaving: a "Try again" that fails at once says so again. Warnings and errors go before every waiting info and success notice. Of those,
 * only `NOTICE_WAITING_LIMIT` wait; the rest are counted in one last "+N more" notice.
 *
 * An `untilClosed` notice goes last. When it is on screen, it makes way and comes back afterwards.
 */
export function enqueueNotice(queue: readonly Notice[], notice: Notice): readonly Notice[] {
  const key = keyOf(notice);
  const says = (n: Notice) => (n.folded ? n.folded.includes(key) : keyOf(n) === key);
  if (queue.some((n) => !n.closing && says(n))) return queue;
  if (notice.untilClosed) return [...queue, notice];
  const staying = queue.filter(staysOpen).map((n) => (n === queue[0] ? { ...n, seen: true } : n));
  return [
    ...enqueuePassing(
      queue.filter((n) => !staysOpen(n)),
      notice,
      key,
    ),
    ...staying,
  ];
}

function enqueuePassing(queue: readonly Notice[], notice: Notice, key: string): readonly Notice[] {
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

/** Marks the shown notice as leaving; one that made way for another in the meantime is dropped. */
export const closeNotice = (queue: readonly Notice[], id: number): readonly Notice[] =>
  queue[0]?.id === id
    ? [{ ...queue[0], closing: true }, ...queue.slice(1)]
    : queue.filter((n) => n.id !== id);

/**
 * Duration of the toast on screen; a warning or error always gets the full time. `null`: it stays.
 */
export const noticeDuration = (queue: readonly Notice[]): number | null => {
  if (queue[0]?.untilClosed) return null;
  if (queue[0]?.action) return NOTICE_ACTION_MS;
  const othersWait = queue.slice(1).some((n) => !n.untilClosed);
  return othersWait && !isUrgent(queue[0]) ? NOTICE_BUSY_MS : NOTICE_MS;
};

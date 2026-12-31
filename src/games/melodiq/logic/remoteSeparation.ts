import type {
  RemoteSeparationHost,
  RemoteSeparationTask,
} from '../../../lib/companion/remoteSeparationApi';

/** What the song menu shows about separation on another device. */
export type RemoteSeparationView =
  /** A request is under way. */
  | { kind: 'open'; task: RemoteSeparationTask }
  /** One entry per device that takes it; `failure` of the last try on top. */
  | { kind: 'offer'; hosts: RemoteSeparationHost[]; failure: string | null }
  /** Nobody takes it: one line says what is missing. */
  | { kind: 'missing'; host: RemoteSeparationHost | null; failure: string | null };

const isOpen = (task: RemoteSeparationTask): boolean =>
  !['done', 'failed', 'cancelled'].includes(task.state);

export function remoteSeparationView(
  songId: string,
  hosts: RemoteSeparationHost[],
  tasks: RemoteSeparationTask[],
): RemoteSeparationView {
  const task = tasks.find((t) => t.songId === songId);
  if (task && isOpen(task)) return { kind: 'open', task };
  const failure = task?.state === 'failed' ? task.error : null;
  const available = hosts.filter((host) => host.available);
  if (available.length > 0) return { kind: 'offer', hosts: available, failure };
  // the device closest to working: one that answers says more than one that does not
  const host = hosts.find((h) => h.reason !== 'unreachable') ?? hosts[0] ?? null;
  return { kind: 'missing', host, failure };
}

/** How far a request is, for its line: the upload by bytes, the job by its own percent. */
export function remoteSeparationPercent(task: RemoteSeparationTask): number | null {
  if (task.state === 'running') return task.progress;
  if (task.state !== 'sending' || task.bytesTotal <= 0) return null;
  return Math.min(100, Math.round((task.bytesDone / task.bytesTotal) * 100));
}

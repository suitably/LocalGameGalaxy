import type { ProcessRunner } from '../process/runner';
import { isEnded } from '../process/tasks';
import type { AutoBlock } from './device';
import { sendOrder } from './logic';
import type { AutoState } from './store';

export interface AutoViewItem {
  songId: string;
  title: string;
  artist: string;
  state: 'running' | 'waiting' | 'failed';
  error: string | null;
}

export interface AutoView {
  enabled: boolean;
  paused: boolean;
  hostId: string | null;
  /** Why no song is sent although some wait. */
  blocked: AutoBlock | null;
  waiting: number;
  /** The device the running song is on. */
  runningOn: string | null;
  /** The running song, then the waiting ones in their order, then the given-up ones. */
  items: AutoViewItem[];
}

export function autoView(
  state: AutoState,
  runner: ProcessRunner,
  blocked: AutoBlock | null,
  playQueue: string[],
): AutoView {
  const open = runner.list().filter((t) => !isEnded(t));
  const running = state.items.filter((i) => i.sent && open.some((t) => t.songId === i.songId));
  const rest = state.items.filter((i) => !i.failed && !running.includes(i));
  // one whose request just ended still waits for its outcome
  const waiting = sendOrder(
    rest.map((i) => ({ ...i, sent: false })),
    playQueue,
  );
  const failed = state.items.filter((i) => i.failed);
  const row = (
    { songId, title, artist, error }: AutoState['items'][number],
    itemState: AutoViewItem['state'],
  ): AutoViewItem => ({ songId, title, artist, state: itemState, error });
  return {
    enabled: state.enabled,
    paused: state.paused,
    hostId: state.hostId,
    blocked: state.enabled && !state.paused && running.length === 0 ? blocked : null,
    waiting: waiting.length,
    runningOn: open.find((t) => t.songId === running[0]?.songId)?.hostName ?? null,
    items: [
      ...running.map((i) => row(i, 'running')),
      ...waiting.map((i) => row(i, 'waiting')),
      ...failed.map((i) => row(i, 'failed')),
    ],
  };
}

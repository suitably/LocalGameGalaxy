/** Commands the host sends to the TV window inside a `REMOTE_COMMAND` message. */
export type TvRemoteCommand =
  | { command: 'WAIT_FOR_DOWNLOAD'; value: { title: string; artist: string } }
  | { command: 'PAUSE' }
  | { command: 'RESUME' }
  | { command: 'NEXT' };

/** Reads a `REMOTE_COMMAND` payload; null for anything that is not a known command. */
export function parseTvRemoteCommand(payload: unknown): TvRemoteCommand | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const { command, value } = payload as { command?: unknown; value?: unknown };
  switch (command) {
    case 'PAUSE':
    case 'RESUME':
    case 'NEXT':
      return { command };
    case 'WAIT_FOR_DOWNLOAD': {
      if (typeof value !== 'object' || value === null) return null;
      const { title, artist } = value as { title?: unknown; artist?: unknown };
      if (typeof title !== 'string' || typeof artist !== 'string') return null;
      return { command, value: { title, artist } };
    }
    default:
      return null;
  }
}

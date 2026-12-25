import type { Server as HttpServer } from 'node:http';

/** Requests in progress get this long; a media stream or a signaling socket would never end. */
const GRACE_MS = 2000;

/**
 * Ends the server on SIGTERM and SIGINT (#1529): no new connections, a short time for running
 * requests, then `stop` and exit. Without it Docker waits 10 s and kills the process, and the
 * programs the server started go on without it.
 *
 * `stop` must be synchronous: the process exits right after it, so a job whose program was stopped
 * cannot record that as its own failure any more.
 */
export function stopOnSignal(server: HttpServer, stop: () => void, graceMs = GRACE_MS): void {
  let stopping = false;
  const finish = () => {
    try {
      stop();
    } catch (e: unknown) {
      console.error('[Server] Error while stopping:', e);
    }
    process.exit(0);
  };
  const onSignal = (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    console.log(`[Server] ${signal} received, stopping...`);
    server.close(finish);
    setTimeout(finish, graceMs);
  };
  process.on('SIGTERM', onSignal);
  process.on('SIGINT', onSignal);
}

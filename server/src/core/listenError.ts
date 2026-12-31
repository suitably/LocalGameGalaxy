import type { Server as HttpServer } from 'node:http';

/**
 * What the owner reads when the server cannot open its port (#2457), or null for an error that is
 * not about the choice of the port. One line, as host apps show the server's last lines.
 *
 * @param portSetting where the port is set, e.g. `"port" in /srv/config.json`
 */
export function listenErrorMessage(
  err: NodeJS.ErrnoException,
  port: number,
  portSetting: string,
): string | null {
  if (err.syscall !== 'listen') return null;
  if (err.code === 'EADDRINUSE') {
    return `Port ${port} is already in use, perhaps by another Nexumia server. Close that program, or set another ${portSetting} and start the server again.`;
  }
  if (err.code === 'EACCES') {
    return `The server may not open port ${port}: it needs more rights for that, as for most ports below 1024. Set another ${portSetting} and start the server again.`;
  }
  return null;
}

/**
 * Ends the server when it cannot open its port. `stop` ends what the start has already begun; it
 * must not save anything, as the files may belong to the server that has the port.
 */
export function exitOnListenError(
  server: HttpServer,
  port: number,
  portSetting: string,
  stop: () => void,
): void {
  server.on('error', (err: NodeJS.ErrnoException) => {
    const message = listenErrorMessage(err, port, portSetting);
    if (!message) throw err; // ends the process with the trace, as without a listener
    stop();
    console.error(`[Server] ${message}`);
    process.exit(1);
  });
}

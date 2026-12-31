import type { Server as HttpServer } from 'node:http';
import { connect } from 'node:net';

const portTakenMessage = (port: number, portSetting: string): string =>
  `Port ${port} is already in use, perhaps by another Nexumia server. Close that program, or set another ${portSetting} and start the server again.`;

/**
 * What the owner reads when the server cannot open its port (#2457), or null for an error that is
 * not about the choice of the port. One line, as host apps show the server's last lines.
 *
 * @param portSetting where the port is set, e.g. `"port" in /srv/config.json`
 */
function listenErrorMessage(
  err: NodeJS.ErrnoException,
  port: number,
  portSetting: string,
): string | null {
  if (err.syscall !== 'listen') return null;
  if (err.code === 'EADDRINUSE') {
    return portTakenMessage(port, portSetting);
  }
  if (err.code === 'EACCES') {
    return `The server may not open port ${port}: it needs more rights for that, as for most ports below 1024. Set another ${portSetting} and start the server again.`;
  }
  return null;
}

/** Whether a program answers on `port` of `host`; one that says nothing for a second does not. */
function answers(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const end = (answered: boolean): void => {
      socket.destroy();
      resolve(answered);
    };
    socket.setTimeout(1000, () => end(false));
    // On Linux the system may choose `port` as this side's port: then the socket reached itself.
    socket.on('connect', () => end(socket.localPort !== port));
    socket.on('error', () => end(false));
  });
}

/**
 * Ends the server when a program on this computer has the port on `localhost` only (#2480). macOS
 * and Windows open the port beside it without an error, and the pairing link reaches that program.
 */
export async function exitOnLocalPortTaken(port: number, portSetting: string): Promise<void> {
  const taken = await Promise.all(['127.0.0.1', '::1'].map((host) => answers(host, port)));
  if (!taken.includes(true)) return;
  console.error(`[Server] ${portTakenMessage(port, portSetting)}`);
  process.exit(1);
}

/**
 * Ends the server when it cannot open its port. Nothing may have been started or changed before:
 * the files may belong to the server that has the port.
 */
export function exitOnListenError(server: HttpServer, port: number, portSetting: string): void {
  server.on('error', (err: NodeJS.ErrnoException) => {
    const message = listenErrorMessage(err, port, portSetting);
    if (!message) throw err; // ends the process with the trace, as without a listener
    console.error(`[Server] ${message}`);
    process.exit(1);
  });
}

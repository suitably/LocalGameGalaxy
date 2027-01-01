import type { Socket } from 'node:net';

/** The open connections of the TLS port by the caller's fingerprint, so that revoking ends them. */
const open = new Map<string, Set<Socket>>();

export function trackPeer(fingerprint: string, socket: Socket): void {
  const sockets = open.get(fingerprint) ?? new Set<Socket>();
  open.set(fingerprint, sockets.add(socket));
  socket.once('close', () => {
    sockets.delete(socket);
    if (sockets.size === 0 && open.get(fingerprint) === sockets) open.delete(fingerprint);
  });
}

/** Cuts every connection of this host, with whatever it was sending or receiving. */
export function dropPeer(fingerprint: string): void {
  for (const socket of open.get(fingerprint) ?? []) socket.destroy();
}

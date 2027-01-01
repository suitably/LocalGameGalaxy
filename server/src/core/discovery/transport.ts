/** Multicast DNS on the local network: IPv4, port 5353, never routed past it. */
import dgram from 'node:dgram';

const GROUP = '224.0.0.251';
const PORT = 5353;

export interface Sender {
  address: string;
  port: number;
}

export interface Transport {
  /** Sends on each of these interfaces, named by their own address. */
  send(message: Buffer, interfaces: string[]): Promise<void>;
  /** Listens on these interfaces too; one that is joined already is left as it is. */
  join(interfaces: string[]): void;
  onMessage(handler: (message: Buffer, from: Sender) => void): void;
  close(): Promise<void>;
}

/**
 * Opens the shared mDNS port next to whatever else listens there (Avahi, Bonjour).
 * @throws when the port cannot be opened
 */
export async function udpTransport(): Promise<Transport> {
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  await new Promise<void>((resolve, reject) => {
    socket.once('error', reject);
    socket.bind(PORT, () => {
      socket.off('error', reject);
      resolve();
    });
  });
  socket.on('error', (e) => console.warn(`[Discovery] ${e.message}`));
  socket.setMulticastTTL(255);
  socket.unref();
  let joined = new Set<string>();
  let queue = Promise.resolve();
  let closed = false;

  const sendOn = (message: Buffer, address: string) =>
    new Promise<void>((done) => {
      if (closed) return done();
      try {
        socket.setMulticastInterface(address);
        // an interface that just went is not worth a line in the log
        socket.send(message, PORT, GROUP, () => done());
      } catch {
        done();
      }
    });

  return {
    // one after the other: the interface is a setting of the socket
    send: (message, interfaces) => {
      for (const address of interfaces) queue = queue.then(() => sendOn(message, address));
      return queue;
    },
    join: (interfaces) => {
      const next = new Set<string>();
      for (const address of interfaces) {
        try {
          if (!joined.has(address)) socket.addMembership(GROUP, address);
          next.add(address);
        } catch (e: unknown) {
          // joined before it went and came back
          if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') next.add(address);
        }
      }
      joined = next;
    },
    onMessage: (handler) => {
      socket.on('message', (message, from) => handler(message, from));
    },
    close: async () => {
      await queue;
      closed = true;
      await new Promise<void>((done) => socket.close(() => done()));
    },
  };
}

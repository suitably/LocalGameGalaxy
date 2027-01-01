import https from 'node:https';
import type { AddressInfo, Socket } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { serve } from '@hono/node-server';
import type { Hono } from 'hono';
import type { HostLinkEnv } from './app';
import type { HostIdentity } from './identity';
import { keyFingerprint } from './certificate';
import { trackPeer } from './peers';

/** What `GET /api/info` announces; both values are public. */
export interface HostLinkInfo {
  port: number;
  fingerprint: string;
}

export interface HostLink extends HostLinkInfo {
  close(): Promise<void>;
}

const HANDSHAKE_TIMEOUT_MS = 10_000;
/** As on the plain port: a large recording over a slow link takes longer than Node's 5 minutes. */
const REQUEST_TIMEOUT_MS = 60 * 60 * 1000;
/** Connections at once, and how many of them may come from hosts this one does not know. */
const MAX_CONNECTIONS = 64;
const MAX_UNKNOWN = 8;
/** A host that is not known gets this long for everything: its answer is a refusal. */
const UNKNOWN_MS = 15_000;

export interface HostLinkOptions {
  /** Whether this fingerprint is a paired host: only those may take their time. */
  isKnown?: (fingerprint: string) => boolean;
  unknownMs?: number;
}

/** Bounds what a caller without a pairing can hold open, and notes who is connected. */
function guardConnections(
  server: https.Server,
  { isKnown = () => false, unknownMs = UNKNOWN_MS }: HostLinkOptions,
): void {
  let unknown = 0;
  server.maxConnections = MAX_CONNECTIONS;
  server.headersTimeout = unknownMs;
  server.prependListener('secureConnection', (socket: TLSSocket) => {
    const certificate = socket.getPeerX509Certificate();
    const fingerprint = certificate ? keyFingerprint(certificate.publicKey) : null;
    if (fingerprint) trackPeer(fingerprint, socket as Socket);
    if (fingerprint && isKnown(fingerprint)) return;
    if (unknown >= MAX_UNKNOWN) {
      socket.destroy();
      return;
    }
    unknown++;
    const timer = setTimeout(() => socket.destroy(), unknownMs);
    socket.once('close', () => {
      clearTimeout(timer);
      unknown--;
    });
  });
}

/**
 * Opens the TLS port for other hosts: TLS 1.3 only, every caller is asked for a certificate and no
 * authority vouches for it, so the app decides by fingerprint. A proxy in front must pass the
 * connection through untouched.
 * @throws the listen error, e.g. EADDRINUSE
 */
export function startHostLink(
  app: Hono<HostLinkEnv>,
  identity: HostIdentity,
  port: number,
  options: HostLinkOptions = {},
): Promise<HostLink> {
  return new Promise((resolve, reject) => {
    const server = serve(
      {
        fetch: app.fetch,
        port,
        createServer: https.createServer,
        serverOptions: {
          key: identity.key,
          cert: identity.cert,
          minVersion: 'TLSv1.3',
          requestCert: true,
          rejectUnauthorized: false,
          handshakeTimeout: HANDSHAKE_TIMEOUT_MS,
        },
      },
      (info: AddressInfo) =>
        resolve({
          port: info.port,
          fingerprint: identity.fingerprint,
          close: () =>
            new Promise((done) => {
              (server as https.Server).closeAllConnections();
              server.close(() => done());
            }),
        }),
    ) as https.Server;
    server.requestTimeout = REQUEST_TIMEOUT_MS;
    guardConnections(server, options);
    server.once('error', reject);
  });
}

import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import type { Hono } from 'hono';
import type { HostLinkEnv } from './app';
import type { HostIdentity } from './identity';

/** What `GET /api/info` announces; both values are public. */
export interface HostLinkInfo {
  port: number;
  fingerprint: string;
}

export interface HostLink extends HostLinkInfo {
  close(): Promise<void>;
}

const HANDSHAKE_TIMEOUT_MS = 10_000;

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
    server.once('error', reject);
  });
}

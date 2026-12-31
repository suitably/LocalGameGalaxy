import type { TLSSocket } from 'node:tls';
import type { HttpBindings } from '@hono/node-server';
import { Hono, type MiddlewareHandler } from 'hono';
import { keyFingerprint } from './certificate';
import type { TrustStore, TrustedHost } from './trustStore';

export type HostLinkEnv = {
  Bindings: HttpBindings;
  Variables: { peer: TrustedHost };
};

/** What this host can do for another one. */
export interface HostFacts {
  version: string;
  capabilities: { aiTools: boolean };
}

/**
 * Lets a trusted host through and attaches its entry. TLS has proved that the caller holds the
 * key of the certificate it sent; who that is, only the fingerprint says. The sender's address
 * and the certificate's names, dates and issuer play no part.
 */
export const requireTrustedHost =
  (trust: TrustStore): MiddlewareHandler<HostLinkEnv> =>
  async (c, next) => {
    const certificate = (c.env.incoming.socket as TLSSocket).getPeerX509Certificate();
    if (!certificate) return c.json({ error: 'A host certificate is required.' }, 401);
    const peer = trust.find(keyFingerprint(certificate.publicKey));
    if (!peer) return c.json({ error: 'This host is not paired.' }, 403);
    c.set('peer', peer);
    // a full disk must not lock a paired host out
    await trust.touch(peer.fingerprint).catch((e: unknown) => {
      console.warn('[HostLink] Could not note the last use:', e);
    });
    await next();
  };

/** The routes of the host link port. Every one of them needs a paired host. */
export function createHostLinkApp(
  trust: TrustStore,
  facts: () => Promise<HostFacts>,
): Hono<HostLinkEnv> {
  const app = new Hono<HostLinkEnv>();
  app.use('*', requireTrustedHost(trust));
  app.get('/api/host-link/whoami', async (c) => {
    const { fingerprint, name, scopes } = c.get('peer');
    return c.json({ caller: { fingerprint, name, scopes }, host: await facts() });
  });
  return app;
}

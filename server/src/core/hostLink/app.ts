import type { TLSSocket } from 'node:tls';
import type { HttpBindings } from '@hono/node-server';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { keyFingerprint } from './certificate';
import type { TrustStore, TrustedHost } from './trustStore';

export type HostLinkEnv = {
  Bindings: HttpBindings;
  Variables: {
    peer: TrustedHost;
    /** Whether the caller may still do this: pairing and rights can end while a request runs. */
    stillAllowed: (scope: string) => boolean;
  };
};

/** What this host can do for another one. */
export interface HostFacts {
  version: string;
  capabilities: { aiTools: boolean };
}

/** The "My devices" grant of a `ref`, or null when it is gone. */
export type GrantLookup = (ref: string) => { name: string; scopes: string[] } | null;

/** `code` of a refusal because of the caller's pairing, not because of a missing right. */
export const NOT_PAIRED = 'not_paired';
export const NOT_CONFIRMED = 'not_confirmed';

/** Refuses a host whose entry lacks the scope (ADR-0015: each direction has its own rights). */
export const requireScope =
  (scope: string): MiddlewareHandler<HostLinkEnv> =>
  async (c, next) => {
    if (!c.get('peer').scopes.includes(scope)) {
      return c.json({ error: 'This host may not do that here.' }, 403);
    }
    await next();
  };

/**
 * Lets a trusted host through and attaches its entry. TLS has proved that the caller holds the
 * key of the certificate it sent; who that is, only the fingerprint says. The sender's address
 * and the certificate's names, dates and issuer play no part.
 */
const requireTrustedHost =
  (trust: TrustStore, grantOf: GrantLookup): MiddlewareHandler<HostLinkEnv> =>
  async (c, next) => {
    const certificate = (c.env.incoming.socket as TLSSocket).getPeerX509Certificate();
    if (!certificate) return c.json({ error: 'A host certificate is required.' }, 401);
    const fingerprint = keyFingerprint(certificate.publicKey);
    const entry = trust.find(fingerprint);
    // an entry of "My devices" counts only as long as its grant does, with the grant's rights
    const grant = entry?.ref ? grantOf(entry.ref) : entry;
    if (!entry || !grant) {
      // only the holder of the key learns that its pairing still waits for the owner
      return trust.pendingCaller(fingerprint)
        ? c.json({ error: 'The check code is not confirmed yet.', code: NOT_CONFIRMED }, 403)
        : c.json({ error: 'This host is not paired.', code: NOT_PAIRED }, 403);
    }
    const peer = { ...entry, name: grant.name, scopes: grant.scopes };
    c.set('peer', peer);
    c.set('stillAllowed', (scope) => {
      const now = trust.find(fingerprint);
      const held = now?.ref ? grantOf(now.ref) : now;
      return now?.ref === entry.ref && !!held?.scopes.includes(scope);
    });
    // a full disk must not lock a paired host out
    await trust.touch(peer.fingerprint).catch((e: unknown) => {
      console.warn('[HostLink] Could not note the last use:', e);
    });
    await next();
  };

/** As on the plain port (`core/bodyLimits.ts`). */
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const UPLOAD = /^\/api\/share\/process\/requests\/[^/]+\/files$/;

/** The routes of the host link port. Every one of them needs a paired host. */
export function createHostLinkApp(
  trust: TrustStore,
  facts: () => Promise<HostFacts>,
  grantOf: GrantLookup,
  /** What a paired host may do here besides asking who it is. */
  routes?: (app: Hono<HostLinkEnv>) => void,
): Hono<HostLinkEnv> {
  const app = new Hono<HostLinkEnv>();
  app.use('*', requireTrustedHost(trust, grantOf));
  const limit = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => c.json({ error: 'Request body too large' }, 413),
  });
  // a file to process is limited to what was announced for it, while it arrives
  app.use('*', (c, next) => (UPLOAD.test(c.req.path) ? next() : limit(c, next)));
  app.get('/api/host-link/whoami', async (c) => {
    const { fingerprint, name, scopes } = c.get('peer');
    return c.json({ caller: { fingerprint, name, scopes }, host: await facts() });
  });
  routes?.(app);
  return app;
}

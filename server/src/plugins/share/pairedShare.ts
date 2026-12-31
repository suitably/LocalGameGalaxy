import { NOT_CONFIRMED, NOT_PAIRED } from '../../core/hostLink/app';
import { linkFetch, type LinkTarget } from '../../core/hostLink/client';
import { hostOf, linkAddress } from '../../core/hostLink/address';
import { entryState } from '../../core/hostLink/entryState';
import { loadHostIdentity } from '../../core/hostLink/identity';
import { TrustStore } from '../../core/hostLink/trustStore';
import type { HostStore, RememberedHost } from './hosts';
import {
  ForgottenError,
  NotPairedError,
  PullError,
  UnreachableError,
  type RemoteShare,
} from './pullClient';

/** How long one address may take to answer before the next one is tried. */
const ANSWER_MS = 5_000;
/** How long a connection counts before it is made anew (and the addresses tried again). */
const SHARE_MS = 2 * 60 * 60 * 1000;

const NOT_PAIRED_HERE = 'Pair this device again for the encrypted connection.';

type Answer = 'ok' | 'not_confirmed' | 'not_paired';

/** What the host at this address says about this one; null when the paired host is not there. */
async function ask(target: LinkTarget): Promise<Answer | null> {
  try {
    const res = await linkFetch(target, '/api/host-link/whoami', {
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    const body = (await res.json()) as { code?: unknown };
    if (res.status === 200) return 'ok';
    if (body.code === NOT_CONFIRMED) return 'not_confirmed';
    return body.code === NOT_PAIRED ? 'not_paired' : null;
  } catch {
    return null;
  }
}

/** The addresses to try, a typed one also with the host's TLS port. */
function candidates(host: RememberedHost, typed?: string): string[] {
  const extra: string[] = [];
  if (typed) {
    const address = linkAddress(typed, host.linkPort);
    if (!address) throw new PullError('That is not a server address.');
    // the owner may have typed the address of the plain port
    extra.push(address, `${hostOf(address)}:${host.linkPort}`);
  }
  return [...new Set([...extra, ...host.addresses])];
}

/**
 * Connects to a paired host over its TLS port (ADR-0015 decision 4): the last working address
 * first, then the others. Which of them answers does not matter, only the pinned fingerprint.
 * A pairing that waited is settled here: confirmed, or dropped when the other owner refused it.
 */
export async function openPairedShare(
  hosts: HostStore,
  id: string,
  typed?: string,
): Promise<RemoteShare> {
  const host = hosts.get(id);
  if (!host) throw new ForgottenError('This device is not remembered.');
  const trust = new TrustStore(() => hosts.stateDir());
  const pin = trust.list().find((h) => h.role === 'host' && h.ref === id);
  if (!pin) throw new NotPairedError(NOT_PAIRED_HERE);
  const identity = loadHostIdentity(hosts.stateDir());

  for (const address of candidates(host, typed)) {
    const target = { address, fingerprint: pin.fingerprint, identity };
    const answer = await ask(target);
    if (answer === null) continue;
    if (answer === 'not_confirmed') {
      hosts.used(id, address);
      throw new NotPairedError('Confirm the check code on the other device first.');
    }
    if (answer === 'not_paired') {
      // a waiting pairing that was refused there, or lapsed
      if (entryState(pin, Date.now()) !== 'confirmed') await trust.removeByRef('host', id);
      throw new ForgottenError('The other device no longer remembers this one.');
    }
    if (pin.pending) await trust.confirm('host', id, pin.pending.check);
    hosts.used(id, address);
    return {
      url: `https://${address}`,
      expiresAt: Date.now() + SHARE_MS,
      fetch: (path, init) => linkFetch(target, path, init),
    };
  }
  hosts.away(id);
  throw new UnreachableError('The other device cannot be reached.');
}

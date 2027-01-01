import { NOT_CONFIRMED, NOT_PAIRED } from '../../core/hostLink/app';
import { linkFetch, type LinkTarget } from '../../core/hostLink/client';
import { hostOf, linkAddress } from '../../core/hostLink/address';
import { entryState } from '../../core/hostLink/entryState';
import { loadHostIdentity } from '../../core/hostLink/identity';
import { hostDiscovery, type HostDiscovery } from '../../core/discovery/discovery';
import { readCappedJson } from '../../utils/cappedBody';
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
    const body = (await readCappedJson(res)) as { code?: unknown } | null;
    if (res.status === 200) return 'ok';
    if (body?.code === NOT_CONFIRMED) return 'not_confirmed';
    return body?.code === NOT_PAIRED ? 'not_paired' : null;
  } catch {
    return null;
  }
}

/**
 * The addresses to try, a typed one also with the host's TLS port; then the last working one,
 * where the network says the key is now, and the older ones.
 */
function candidates(host: RememberedHost, found: string[], typed?: string): string[] {
  const extra: string[] = [];
  if (typed) {
    const address = linkAddress(typed, host.linkPort);
    if (!address) throw new PullError('That is not a server address.');
    // the owner may have typed the address of the plain port
    extra.push(address, `${hostOf(address)}:${host.linkPort}`);
  }
  const [last, ...older] = host.addresses;
  return [...new Set([...extra, ...(last ? [last] : []), ...found, ...older])];
}

/** What ends the connections to a host at once when it is forgotten. */
const forgotten = new Map<string, AbortController>();
const keyOf = (hosts: HostStore, id: string) => `${hosts.stateDir()}\n${id}`;

function forgetSignal(key: string): AbortSignal {
  const controller = forgotten.get(key) ?? new AbortController();
  forgotten.set(key, controller);
  return controller.signal;
}

/** Cuts what runs to this host right now: uploads, copies and streams. */
export function cutPairedShares(hosts: HostStore, id: string): void {
  const key = keyOf(hosts, id);
  forgotten.get(key)?.abort(new ForgottenError('This device is not remembered any more.'));
  forgotten.delete(key);
}

const pinOf = (trust: TrustStore, id: string) =>
  trust.list().find((h) => h.role === 'host' && h.ref === id);

/**
 * Whether the paired host itself, asked at its known addresses, no longer trusts this one. False
 * when it cannot be asked: only its own answer under the pinned key counts.
 */
export async function forgottenThere(
  hosts: HostStore,
  id: string,
  discovery: HostDiscovery = hostDiscovery,
): Promise<boolean> {
  const host = hosts.get(id);
  const pin = pinOf(new TrustStore(() => hosts.stateDir()), id);
  if (!host || !pin) return true;
  const identity = loadHostIdentity(hosts.stateDir());
  for (const address of candidates(host, discovery.linkAddresses(pin.fingerprint))) {
    const answer = await ask({ address, fingerprint: pin.fingerprint, identity });
    if (answer !== null) return answer !== 'ok';
  }
  return false;
}

/**
 * Connects to a paired host over its TLS port (ADR-0015 decision 4): the last working address
 * first, then the others, also those found on the local network (a host with a new address is
 * found without typing). Which of them answers does not matter, only the pinned fingerprint.
 * A pairing is usable only once the user of this host confirmed the check code; until then the
 * other host is only asked whether it refused, and nothing is read from it or sent to it.
 */
export async function openPairedShare(
  hosts: HostStore,
  id: string,
  typed?: string,
  discovery: HostDiscovery = hostDiscovery,
): Promise<RemoteShare> {
  const host = hosts.get(id);
  if (!host) throw new ForgottenError('This device is not remembered.');
  const trust = new TrustStore(() => hosts.stateDir());
  const pin = pinOf(trust, id);
  if (!pin) throw new NotPairedError(NOT_PAIRED_HERE);
  const identity = loadHostIdentity(hosts.stateDir());

  const tried = new Set<string>();
  const untried = () =>
    candidates(host, discovery.linkAddresses(pin.fingerprint), typed).filter((a) => !tried.has(a));
  let addresses = untried();
  // nothing answers: ask the network once where the host is now
  for (let asked = false; addresses.length > 0 || !asked;) {
    if (addresses.length === 0) {
      asked = true;
      await discovery.lookAgain();
      addresses = untried();
      continue;
    }
    const address = addresses.shift() as string;
    tried.add(address);
    const target = { address, fingerprint: pin.fingerprint, identity };
    const answer = await ask(target);
    if (answer === null) continue;
    if (answer === 'not_paired') {
      // a waiting pairing that was refused there, or lapsed
      if (entryState(pin, Date.now()) !== 'confirmed') await trust.removeByRef('host', id);
      throw new ForgottenError('The other device no longer remembers this one.');
    }
    hosts.used(id, address);
    if (pin.pending) {
      throw new NotPairedError('Compare the check code and confirm it on this device first.');
    }
    if (answer === 'not_confirmed') {
      throw new NotPairedError('Confirm the check code on the other device first.');
    }
    const gone = forgetSignal(keyOf(hosts, id));
    return {
      url: `https://${address}`,
      hostId: id,
      expiresAt: Date.now() + SHARE_MS,
      fetch: async (path, init = {}) => {
        // asked at every request: the host may have been forgotten or paired anew meanwhile
        const now = pinOf(trust, id);
        if (!hosts.get(id) || now?.fingerprint !== pin.fingerprint || now.pending) {
          throw new ForgottenError('This device is not remembered any more.');
        }
        const signal = init.signal ? AbortSignal.any([init.signal, gone]) : gone;
        return linkFetch(target, path, { ...init, signal });
      },
    };
  }
  hosts.away(id);
  throw new UnreachableError('The other device cannot be reached.');
}

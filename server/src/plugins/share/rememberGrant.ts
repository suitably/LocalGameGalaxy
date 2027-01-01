import type { HostStore } from './hosts';
import type { HostPairing } from './pairing';
import { forgottenThere } from './pairedShare';
import type { redeemShare } from './pullClient';

type Grant = NonNullable<Awaited<ReturnType<typeof redeemShare>>['grant']>;

/**
 * Runs `work` on the file of remembered hosts. A folder that cannot be written costs only the
 * remembering: a connection works without it, and its one-time code would be used up.
 */
export function orUnremembered<T>(work: () => T): T | undefined {
  try {
    return work();
  } catch (e: unknown) {
    const reason = (e as NodeJS.ErrnoException).code ?? 'unknown error';
    console.warn(`[Share] The remembered devices could not be stored (${reason}).`);
    return undefined;
  }
}

/**
 * Stores what the sharing host gave, once this side's user chose to remember it. True when it was
 * not stored because another key is already pinned for that device.
 */
export async function rememberGrant(
  hosts: HostStore,
  pairing: HostPairing | undefined,
  url: string,
  grant: Grant,
): Promise<boolean> {
  const { serverId: id, link, scopes } = grant;
  if (pairing?.clashes(id, link.fingerprint)) return true;
  // a pairing that works is not touched by a code: whoever shares could name any paired host
  if (pairing?.confirmedHost(id, link.fingerprint) && !(await forgottenThere(hosts, id))) {
    return false;
  }
  const { hostname, host } = new URL(url);
  const name = grant.name || host;
  orUnremembered(() =>
    hosts.save({ id, name, scopes, linkPort: link.port }, `${hostname}:${link.port}`),
  );
  // like the grant itself, a pin that cannot be stored costs only the remembering
  await pairing
    ?.accept({ id, name, scopes }, link)
    .catch(() => console.warn('[Share] The fingerprint could not be stored.'));
  return false;
}

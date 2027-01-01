import type { HostStore } from '../hosts';
import { openPairedShare } from '../pairedShare';
import { NotPairedError, PullError, UnreachableError } from '../pullClient';
import { fetchCapability } from './client';
import type { ProcessBlock } from './types';

export interface ProcessHost {
  hostId: string;
  name: string;
  available: boolean;
  /** Why not; null when available. `unsupported`: an older server. */
  reason: ProcessBlock | 'unreachable' | 'forgotten' | 'not_paired' | 'unsupported' | null;
}

/** Asks one remembered server whether it takes separation requests of this one. */
export async function probeHost(
  hosts: HostStore,
  { id, name }: { id: string; name: string },
): Promise<ProcessHost> {
  const none = { hostId: id, name, available: false };
  try {
    const capability = await fetchCapability(await openPairedShare(hosts, id));
    if (!capability) return { ...none, reason: 'unsupported' };
    const { available, reason } = capability;
    return { ...none, available, reason };
  } catch (e: unknown) {
    if (e instanceof UnreachableError) return { ...none, reason: 'unreachable' };
    if (e instanceof NotPairedError) return { ...none, reason: 'not_paired' };
    if (e instanceof PullError) return { ...none, reason: 'forgotten' };
    throw e;
  }
}

/** Asks every remembered server. */
export const processHosts = (hosts: HostStore): Promise<ProcessHost[]> =>
  Promise.all(hosts.list().map((host) => probeHost(hosts, host)));

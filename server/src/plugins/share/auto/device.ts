import type { HostStore } from '../hosts';
import { probeHost, processHosts, type ProcessHost } from '../process/hostCapabilities';

/** Why no song is sent although some wait. */
export type AutoBlock = 'no_device' | 'choose_device' | 'busy' | NonNullable<ProcessHost['reason']>;

export type Target = { host: ProcessHost; blocked: null } | { host: null; blocked: AutoBlock };

const judge = (host: ProcessHost): Target =>
  host.available ? { host, blocked: null } : { host: null, blocked: host.reason ?? 'unreachable' };

/** The device the next song goes to: the chosen one, else the only one that can separate. */
export async function targetDevice(hosts: HostStore, chosen: string | null): Promise<Target> {
  if (chosen) {
    const known = hosts.list().find((host) => host.id === chosen);
    if (!known) return { host: null, blocked: 'forgotten' };
    return judge(await probeHost(hosts, known));
  }
  const found = await processHosts(hosts);
  const able = found.filter((host) => host.available);
  if (able.length === 1) return judge(able[0]);
  if (able.length > 1) return { host: null, blocked: 'choose_device' };
  // one that answers says more than one that does not
  const closest = found.find((host) => host.reason !== 'unreachable') ?? found[0];
  return closest ? judge(closest) : { host: null, blocked: 'no_device' };
}

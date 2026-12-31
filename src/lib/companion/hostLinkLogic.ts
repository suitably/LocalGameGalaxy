/** Pairing of "My devices" for the encrypted connection: what a device list asks of the user. */
import type { HostLinkStatus } from './libraryShareApi';

interface Paired {
  id: string;
  name: string;
  link?: HostLinkStatus;
}

export interface Comparison {
  id: string;
  name: string;
  check: string;
}

export const pendingComparisons = (devices: readonly Paired[]): Comparison[] =>
  devices.flatMap(({ id, name, link }) =>
    link?.state === 'pending' ? [{ id, name, check: link.check }] : [],
  );

export const hasPending = (devices: readonly Paired[]): boolean =>
  pendingComparisons(devices).length > 0;

/**
 * The check code to show now: the one the user asked for, else the first that they did not put
 * off.
 */
export function nextToCompare(
  devices: readonly Paired[],
  putOff: ReadonlySet<string>,
  asked: string | null,
): Comparison | null {
  const open = pendingComparisons(devices);
  return open.find((c) => c.check === asked) ?? open.find((c) => !putOff.has(c.check)) ?? null;
}

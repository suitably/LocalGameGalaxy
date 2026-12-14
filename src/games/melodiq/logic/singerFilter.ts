/**
 * Drops phones that are gone from a singer list (connected by device or profile id). Used for
 * a starting song and by `startingSingers` in `lastSingers.ts`.
 */
interface FilterableSinger {
  deviceId: string;
  profileId?: string;
  isRemote?: boolean;
}

/** `connectedIds` null = the connected phones are not known yet: nothing is dropped. */
export function withoutDisconnectedRemotes<T extends FilterableSinger>(
  singers: readonly T[],
  connectedIds: ReadonlySet<string> | null,
): T[] {
  if (!connectedIds) return [...singers];
  return singers.filter(
    (p) =>
      !p.isRemote ||
      connectedIds.has(p.deviceId) ||
      (p.profileId !== undefined && connectedIds.has(p.profileId)),
  );
}

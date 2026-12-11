/** Ids (device and peer ids) of the connected phones; null until the host knows them. */
let connectedIds: ReadonlySet<string> | null = null;

export function setConnectedSingerIds(ids: ReadonlySet<string> | null): void {
  connectedIds = ids;
}

export function getConnectedSingerIds(): ReadonlySet<string> | null {
  return connectedIds;
}

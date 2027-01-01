import type {
  RemoteDevice,
  RemoteDownload,
  RemoteLibraryStatus,
} from '../../../lib/companion/remoteLibraryApi';

/** Devices whose songs just left the list: they answered before and do not now. */
export const newlyAway = (before: RemoteDevice[], after: RemoteDevice[]): RemoteDevice[] =>
  after.filter(
    (device) =>
      device.state === 'away' &&
      before.some((b) => b.hostId === device.hostId && b.state === 'online'),
  );

export const isDownloading = (download: RemoteDownload | null): boolean =>
  download?.status === 'pending' || download?.status === 'running';

export const downloadPercent = ({ bytesDone, bytesTotal }: RemoteDownload): number =>
  bytesTotal > 0 ? Math.min(100, Math.round((bytesDone / bytesTotal) * 100)) : 0;

/** Whether the song list has to be read again after this status. */
export function needsReload(
  before: RemoteLibraryStatus | null,
  after: RemoteLibraryStatus,
): boolean {
  // the first status: the list may have been read before the devices had answered
  if (!before) return after.devices.some((d) => d.state === 'online');
  if (before.revision !== after.revision) return true;
  return after.download?.status === 'done' && isDownloading(before.download);
}

/** The list without the songs of other devices, for what is kept for the next start. */
export const withoutRemoteSongs = <T>(songs: T[]): T[] =>
  songs.filter((song) => !(song as { origin?: unknown }).origin);

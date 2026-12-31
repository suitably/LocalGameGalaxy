import { useCallback, useMemo } from 'react';
import { useDeviceSongs } from './useDeviceSongs';
import { useLocalLibrary } from './useLocalLibrary';

/**
 * Songs read as files on this device: a folder opened in the browser, and the Android app's own.
 * `withDeviceSongs` is false on a phone client.
 */
export function useSongFiles(withDeviceSongs: boolean) {
  const localLibrary = useLocalLibrary();
  const device = useDeviceSongs(withDeviceSongs);
  const { localSongs, rescanFolder } = localLibrary;
  const { refresh: refreshDevice } = device;

  const songs = useMemo(() => [...localSongs, ...device.songs], [localSongs, device.songs]);

  /** Reads both again; resolves with the app's own songs, undefined when it has none to read. */
  const refresh = useCallback(async () => {
    const [deviceSongs] = await Promise.all([refreshDevice(), rescanFolder()]);
    return deviceSongs;
  }, [refreshDevice, rescanFolder]);

  return { localLibrary, songs, refresh, isLoading: device.isLoading || localLibrary.isScanning };
}

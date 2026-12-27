import { useCallback, useEffect, useRef, useState } from 'react';
import { hasSongStore, onDeviceSongsChanged, openDeviceDirectory } from '../../../lib/deviceSongs';
import { createLogger } from '../../../lib/logger';
import { readDeviceCover } from '../logic/deviceCovers';
import { scanLocalDirectory, type LocalSong } from '../logic/localLibraryProvider';

const log = createLogger('useDeviceSongs');

/**
 * The songs the Android app stores itself (`src/lib/deviceSongs`); none in a browser. `enabled` is
 * false on a phone client, which lists its host's songs only.
 */
export function useDeviceSongs(enabled: boolean) {
  const isAvailable = enabled && hasSongStore();
  const [songs, setSongs] = useState<LocalSong[]>([]);
  const [isLoading, setIsLoading] = useState(isAvailable);
  /** Number of the newest scan; an older one that ends later does not replace its list. */
  const latestScan = useRef(0);

  /** Reads the folder again; undefined when there is none or it cannot be read. */
  const refresh = useCallback(async (): Promise<LocalSong[] | undefined> => {
    if (!isAvailable) return undefined;
    const scan = ++latestScan.current;
    try {
      const directory = await openDeviceDirectory();
      const found = await scanLocalDirectory(directory, undefined, {
        source: 'device',
        readCover: readDeviceCover,
      });
      if (scan === latestScan.current) setSongs(found);
      return found;
    } catch (e) {
      log.warn('songs on this device not readable', e);
      return undefined;
    } finally {
      if (scan === latestScan.current) setIsLoading(false);
    }
  }, [isAvailable]);

  useEffect(() => {
    if (!isAvailable) return;
    const load = async () => {
      await refresh();
    };
    void load();
    return onDeviceSongsChanged(() => void refresh());
  }, [isAvailable, refresh]);

  return { songs, isLoading, refresh };
}

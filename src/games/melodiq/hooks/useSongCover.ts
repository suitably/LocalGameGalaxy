import { useEffect, useState } from 'react';
import { cachedHostCover, loadHostCover } from '../logic/phoneSongCovers';
import { coverUrlOf, type CoverSource } from '../logic/songStatus';
import { useIsPhoneClient } from './useIsPhoneClient';

/** Rows that only pass by while scrolling ask for nothing. */
const SETTLE_MS = 200;

/**
 * Cover URL of a song in a list, or null. On a phone a song that has a cover but came without one
 * gets it from the host once its row stays on screen (#1735).
 */
export function useSongCover(song: CoverSource & { id?: unknown }): string | null {
  const own = coverUrlOf(song);
  const isPhone = useIsPhoneClient();
  const id = isPhone && !own && song.hasCover && typeof song.id === 'string' ? song.id : undefined;
  const [loaded, setLoaded] = useState<{ id: string; cover: string } | null>(null);

  useEffect(() => {
    if (!id || cachedHostCover(id)) return;
    let active = true;
    const timer = setTimeout(() => {
      void loadHostCover(id).then((cover) => {
        if (active && cover) setLoaded({ id, cover });
      });
    }, SETTLE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id]);

  if (own || !id) return own;
  return loaded?.id === id ? loaded.cover : (cachedHostCover(id) ?? null);
}

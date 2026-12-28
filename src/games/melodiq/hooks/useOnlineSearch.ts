import { useEffect, useEffectEvent, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { isDeviceSongHost } from '../../../lib/deviceSongs';
import { melodiqFetch } from '../api/melodiqFetch';
import { type UsdbSongItem } from '../types';
import { isUsdbLoginRequiredError, navigateToUsdbSettings } from '../utils/usdbNavigation';

/** `idle` without words to search for; `searching` from the first key on. */
export type OnlineSearch =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'done'; songs: UsdbSongItem[] }
  | { kind: 'failed'; error: unknown };

const DEBOUNCE_MS = 800;
/** Above the server's own 20 s per USDB request, so that its reason arrives; below the phone link's 60 s. */
const SEARCH_TIMEOUT_MS = 50_000;

const IDLE: OnlineSearch = { kind: 'idle' };
const SEARCHING: OnlineSearch = { kind: 'searching' };

/** Searches USDB for `query` while `enabled`. The state always belongs to the current words (#2265). */
export function useOnlineSearch(query: string, enabled: boolean) {
  const navigate = useNavigate();
  const location = useLocation();
  /** The app asks USDB itself and has no login that works: shown as a dialog. */
  const [needsUsdbSignIn, setNeedsUsdbSignIn] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState({ key: '', state: IDLE });

  // A new search drops the songs or the error of the one before during render (#846)
  const key = enabled && query ? `${attempt} ${query}` : '';
  if (search.key !== key) setSearch({ key, state: key ? SEARCHING : IDLE });

  const askForLogin = useEffectEvent(() => {
    // a phone's search is answered by its host
    const isClient = new URLSearchParams(location.search).get('role') === 'client';
    if (!isClient && isDeviceSongHost()) setNeedsUsdbSignIn(true);
    else navigateToUsdbSettings(navigate, location);
  });

  useEffect(() => {
    if (!key) return;
    let current = true;

    const timer = setTimeout(async () => {
      try {
        const data = await melodiqFetch<UsdbSongItem[] | { songs?: UsdbSongItem[] }>(
          `/api/usdb/search?q=${encodeURIComponent(query)}`,
          { timeoutMs: SEARCH_TIMEOUT_MS },
        );
        if (!current) return;
        const songs = Array.isArray(data) ? data : (data.songs ?? []);
        setSearch({ key, state: { kind: 'done', songs } });
      } catch (error: unknown) {
        if (!current) return;
        console.error(error);
        setSearch({ key, state: { kind: 'failed', error } });
        if (isUsdbLoginRequiredError(error)) askForLogin();
      }
    }, DEBOUNCE_MS);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, query]);

  const retryOnlineSearch = () => setAttempt((n) => n + 1);

  const closeUsdbSignIn = (signedIn: boolean) => {
    setNeedsUsdbSignIn(false);
    if (signedIn) retryOnlineSearch();
  };

  return { onlineSearch: search.state, retryOnlineSearch, needsUsdbSignIn, closeUsdbSignIn };
}

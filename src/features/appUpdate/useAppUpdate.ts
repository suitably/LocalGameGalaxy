/**
 * Asks whether to load a new build; never reloads by itself (#2500) [ID: HOOK-APP-UPDATE]
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useNotify } from '../../hooks/notifyContextCore';
import { onAppUpdate, readyAppUpdate } from '../../lib/appUpdate';
import { isScreenRoute } from '../tv/screenRoute';

/**
 * Where the page is: a running game, a party room and a TV view (nobody operates it) stay quiet,
 * and so does Settings → About, whose card offers the build itself (`AppVersionSection`).
 */
function placeOf(pathname: string, search: string): 'hub' | 'quiet' | 'elsewhere' {
  if (pathname === '/') return 'hub';
  const playing = pathname.startsWith('/games/') || pathname.startsWith('/party');
  const offersItself = pathname === '/settings/about';
  return playing || offersItself || isScreenRoute(pathname, search) ? 'quiet' : 'elsewhere';
}

/**
 * On the hub the question stays until it is answered; it makes way for a game and is back on the
 * next return. Elsewhere, for example in the settings, it shows once and goes away by itself.
 */
export function useAppUpdate(): void {
  const available = useSyncExternalStore(onAppUpdate, readyAppUpdate) !== null;
  const { pathname, search } = useLocation();
  const place = placeOf(pathname, search);
  const notify = useNotify();
  // the texts load after the first render; without them the toast would show its key
  const { t, ready } = useTranslation();
  const answered = useRef(false);
  const askedElsewhere = useRef(false);

  useEffect(() => {
    if (!available || !ready || place === 'quiet' || answered.current) return;
    if (place === 'elsewhere') {
      if (askedElsewhere.current) return;
      askedElsewhere.current = true;
    }
    const left = new AbortController();
    notify(
      t('common.updateReady'),
      'info',
      {
        label: t('common.reloadPage'),
        // The latest step: another tab may have activated the build meanwhile.
        onClick: () => readyAppUpdate()?.load(),
      },
      {
        untilClosed: place === 'hub',
        signal: left.signal,
        onClosed: () => {
          if (place === 'hub') answered.current = true;
        },
      },
    );
    return () => left.abort();
  }, [available, place, notify, ready, t]);
}

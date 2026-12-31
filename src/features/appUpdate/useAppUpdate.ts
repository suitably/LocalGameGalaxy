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
 * On the hub the question stays until it is answered. In a game it goes away by itself, and the
 * hub asks once more. A TV view, which nobody operates, says nothing: its next start has the build.
 */
export function useAppUpdate(): void {
  const update = useSyncExternalStore(onAppUpdate, readyAppUpdate);
  const { pathname, search } = useLocation();
  const onScreen = isScreenRoute(pathname, search);
  const onHub = pathname === '/';
  const notify = useNotify();
  // the texts load after the first render; without them the toast would show its key
  const { t, ready } = useTranslation();
  const asked = useRef<'no' | 'elsewhere' | 'hub'>('no');

  useEffect(() => {
    if (!update || !ready || onScreen) return;
    if (asked.current === 'hub' || (asked.current === 'elsewhere' && !onHub)) return;
    asked.current = onHub ? 'hub' : 'elsewhere';
    notify(
      t('common.updateReady'),
      'info',
      {
        label: t('common.reloadPage'),
        // The latest step: another tab may have activated the build meanwhile.
        onClick: () => readyAppUpdate()?.load(),
      },
      { untilClosed: onHub },
    );
  }, [update, onHub, onScreen, notify, ready, t]);
}

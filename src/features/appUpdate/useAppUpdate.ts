/**
 * Loads a new build when nothing gets lost: at once on the hub, elsewhere one toast offers it
 * [ID: HOOK-APP-UPDATE]
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { isKeepAlivePath } from '../../components/Layout/keepAliveRoutes';
import { useNotify } from '../../hooks/notifyContextCore';
import { onAppUpdate, readyAppUpdate } from '../../lib/appUpdate';
import { findOpenModal } from '../../lib/backNavigation';
import { gameRegistry } from '../../lib/gameRegistry';
import { acceptScreenRoute } from '../../lib/tvPairing';
import { TV_START_PATH } from '../tv/useTvStartRedirect';
import { updateStep } from './updatePolicy';

/** How often the hub looks whether the open dialog was closed. */
const RECHECK_MS = 1_000;

/** The TV start page, a game's TV route or a read-only TV screen (tabletop `?role=screen`). */
const isScreen = (path: string, search: string): boolean =>
  path === TV_START_PATH ||
  acceptScreenRoute(path + search) !== null ||
  gameRegistry.getGames().some((g) => g.standaloneRoutes?.some((r) => r.path === path));

/** Whether a party room is open; undefined until asked, which happens once `needed`. */
function useRoomOpen(needed: boolean): boolean | undefined {
  const [open, setOpen] = useState<boolean>();
  useEffect(() => {
    if (!needed) return;
    let stop: (() => void) | undefined;
    let left = false;
    void import('../party/hooks/useOpenPartyRoom').then(({ watchOpenPartyRoom }) => {
      if (!left) stop = watchOpenPartyRoom((room) => setOpen(room !== null));
    });
    return () => {
      left = true;
      stop?.();
    };
  }, [needed]);
  return open;
}

export function useAppUpdate(): void {
  const update = useSyncExternalStore(onAppUpdate, readyAppUpdate);
  const { pathname, search } = useLocation();
  const onScreen = isScreen(pathname, search);
  const roomOpen = useRoomOpen(update !== null);
  const notify = useNotify();
  // the texts load after the first render; without them the toast would show its key
  const { t, ready } = useTranslation();
  // A keep-alive game stays mounted after its first visit, with its music, phones and TV.
  const keptGame = useRef(false);
  const told = useRef(false);

  useEffect(() => {
    if (isKeepAlivePath(pathname)) keptGame.current = true;
  }, [pathname]);

  useEffect(() => {
    if (!update || !ready || roomOpen === undefined) return;
    const check = () => {
      const step = updateStep({
        onHub: pathname === '/',
        onScreen,
        sessionBehind: roomOpen || keptGame.current,
        modalOpen: findOpenModal() !== null,
      });
      if (step === 'wait') return;
      clearInterval(timer);
      if (step === 'load') update.load();
      else if (!told.current) {
        told.current = true;
        notify(t('common.updateReady'), 'info', {
          label: t('common.reloadPage'),
          // The latest step: another tab may have activated the build meanwhile.
          onClick: () => readyAppUpdate()?.load(true),
        });
      }
    };
    const timer = setInterval(check, RECHECK_MS);
    check();
    return () => clearInterval(timer);
  }, [update, pathname, onScreen, roomOpen, notify, ready, t]);
}

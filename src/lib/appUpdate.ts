/**
 * New builds of the web app [ID: LIB-APP-UPDATE]. The service worker downloads one in the
 * background; it is loaded only when `load` is called (policy: `src/features/appUpdate/`).
 */
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { createLogger } from './logger';

const log = createLogger('PWA');

export interface AppUpdate {
  /**
   * Loads the new build, which reloads the page. With `now` in any case (the user asked for it);
   * without, a page that has moved on until the new worker took over gets another `AppUpdate`.
   */
  load: (now?: boolean) => void;
}

interface UpdateHost {
  worker: Pick<ServiceWorkerContainer, 'controller' | 'addEventListener'> | undefined;
  reload: () => void;
}

const browserHost = (): UpdateHost => ({
  worker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
  reload: () => window.location.reload(),
});

let ready: AppUpdate | null = null;
const listeners = new Set<() => void>();

function publish(update: AppUpdate): void {
  ready = update;
  listeners.forEach((listener) => listener());
}

/** The new build that waits to be loaded, or null. A new object for each step of an update. */
export const readyAppUpdate = (): AppUpdate | null => ready;

export function onAppUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Registers the service worker; call once at the start with `registerSW` of vite-plugin-pwa. */
export function watchAppUpdates(
  registerSW: (options: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void>,
  { worker, reload }: UpdateHost = browserHost(),
): void {
  let asked = false;
  let reloadNow = false;
  const activate = registerSW({
    immediate: true,
    onNeedRefresh() {
      log.debug('A new build is ready.');
      publish({
        load(now = false) {
          asked = true;
          reloadNow ||= now;
          void activate();
        },
      });
    },
    // The plugin would reload the page here, also when another tab loaded the new build.
    onNeedReload() {},
    onOfflineReady() {
      log.debug('PWA is ready to work offline.');
    },
  });

  let controlled = !!worker?.controller;
  worker?.addEventListener('controllerchange', () => {
    // The first worker of a new visitor takes over the build it belongs to.
    const firstInstall = !controlled && !asked;
    controlled = true;
    if (firstInstall) return;
    if (reloadNow) reload();
    else publish({ load: reload });
  });
}

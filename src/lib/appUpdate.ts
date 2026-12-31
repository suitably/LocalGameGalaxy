/**
 * New builds of the web app [ID: LIB-APP-UPDATE]. The service worker downloads one in the
 * background; it is loaded only when `load` is called, which the user decides (#2500).
 */
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { createLogger } from './logger';

const log = createLogger('PWA');

/** How often at most a page that comes back into view looks for a new build. */
export const RETURN_CHECK_MS = 60 * 60 * 1000;

export interface AppUpdate {
  /** Loads the new build, which reloads the page. */
  load: () => void;
}

interface UpdateHost {
  worker:
    Pick<ServiceWorkerContainer, 'controller' | 'addEventListener' | 'getRegistration'> | undefined;
  reload: () => void;
}

const browserHost = (): UpdateHost => ({
  worker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
  reload: () => window.location.reload(),
});

let host: UpdateHost | null = null;
let activateWaiting = () => {};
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
  updateHost: UpdateHost = browserHost(),
): void {
  host = updateHost;
  const { worker, reload } = updateHost;
  let asked = false;
  const activate = registerSW({
    immediate: true,
    onNeedRefresh() {
      log.debug('A new build is ready.');
      publish({ load: activateWaiting });
    },
    // The plugin would reload the page here, also when another tab loaded the new build.
    onNeedReload() {},
    onOfflineReady() {
      log.debug('PWA is ready to work offline.');
    },
  });
  activateWaiting = () => {
    asked = true;
    void activate();
  };

  let controlled = !!worker?.controller;
  worker?.addEventListener('controllerchange', () => {
    // The first worker of a new visitor takes over the build it belongs to.
    const firstInstall = !controlled && !asked;
    controlled = true;
    if (firstInstall) return;
    if (asked) reload();
    else publish({ load: reload });
  });
  lookOnReturn(worker);
}

/** The browser looks only when a page is opened; a tab or an installed app stays open for days. */
function lookOnReturn(worker: UpdateHost['worker']): void {
  if (!worker) return;
  let lastLook = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastLook < RETURN_CHECK_MS) return;
    lastLook = Date.now();
    worker
      .getRegistration()
      .then((registration) => registration?.update())
      .catch((e: unknown) => log.debug('no look for a new build, probably offline', e));
  });
}

/** Resolves once the worker has downloaded its build, or could not. */
const downloaded = (installing: ServiceWorker) =>
  new Promise<void>((resolve) => {
    const check = () => installing.state !== 'installing' && resolve();
    installing.addEventListener('statechange', check);
    check();
  });

/**
 * Looks for a new build now and downloads it. Null: this page runs the newest one. Rejects when
 * that cannot be found out (offline) or the download fails.
 */
export async function findAppUpdate(onDownload: () => void = () => {}): Promise<AppUpdate | null> {
  const { worker, reload } = host ?? browserHost();
  const registration = await worker?.getRegistration();
  if (!registration) {
    // Nothing of the app is kept here (`http://` on the LAN): a reload brings the newest build,
    // but only while the server answers.
    const { ok, status } = await fetch('/', { cache: 'reload' });
    if (!ok) throw new Error(`HTTP ${status}`);
    return { load: reload };
  }
  let failure: unknown = null;
  try {
    await registration.update();
    const { installing } = registration;
    if (installing) {
      onDownload();
      await downloaded(installing);
      if (installing.state === 'redundant') failure = new Error('The new build was not installed');
    }
  } catch (e) {
    failure = e;
  }
  // Without an active worker the one that waits is the first and belongs to this page.
  if (registration.waiting && registration.active) return { load: activateWaiting };
  // Another tab loaded a build that this page does not run yet.
  if (ready) return ready;
  if (failure) throw failure;
  return null;
}

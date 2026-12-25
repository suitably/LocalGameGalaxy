import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';

/** The page side of a service worker update; the real worker is covered by `e2e:app-update`. */
async function openPage({ controlled }: { controlled: boolean }) {
  vi.resetModules(); // the ready build is kept per page
  const { watchAppUpdates, readyAppUpdate, onAppUpdate } = await import('./appUpdate');
  let options: RegisterSWOptions = {};
  let takeOver = () => {};
  const activate = vi.fn(async () => {});
  const reload = vi.fn();
  const worker = {
    controller: controlled ? ({} as ServiceWorker) : null,
    addEventListener: (_type: string, listener: () => void) => {
      takeOver = listener;
    },
  } as unknown as ServiceWorkerContainer;
  watchAppUpdates(
    (o) => {
      options = o;
      return activate;
    },
    { worker, reload },
  );
  return {
    readyAppUpdate,
    onAppUpdate,
    activate,
    reload,
    downloaded: () => options.onNeedRefresh?.(),
    pluginWantsReload: () => options.onNeedReload?.(),
    takeOver: () => takeOver(),
  };
}

describe('a new build (#1456)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('is announced and neither activated nor loaded by itself', async () => {
    const page = await openPage({ controlled: true });
    const heard = vi.fn();
    page.onAppUpdate(heard);
    page.downloaded();
    expect(heard).toHaveBeenCalledOnce();
    expect(page.readyAppUpdate()).not.toBeNull();
    expect(page.activate).not.toHaveBeenCalled();
    expect(page.reload).not.toHaveBeenCalled();
  });

  it('is loaded once its worker took over when the user asked for it', async () => {
    const page = await openPage({ controlled: true });
    page.downloaded();
    page.readyAppUpdate()?.load(true);
    expect(page.activate).toHaveBeenCalledOnce();
    expect(page.reload).not.toHaveBeenCalled();
    page.takeOver();
    expect(page.reload).toHaveBeenCalledOnce();
  });

  it('asks again when its worker took over without the user asking', async () => {
    const page = await openPage({ controlled: true });
    page.downloaded();
    const waiting = page.readyAppUpdate();
    waiting?.load();
    page.takeOver();
    expect(page.reload).not.toHaveBeenCalled();
    expect(page.readyAppUpdate()).not.toBe(waiting);
    page.readyAppUpdate()?.load();
    expect(page.reload).toHaveBeenCalledOnce();
  });

  it('loaded by another tab does not reload this one', async () => {
    const page = await openPage({ controlled: true });
    page.takeOver();
    page.pluginWantsReload();
    expect(page.reload).not.toHaveBeenCalled();
    expect(page.readyAppUpdate()).not.toBeNull();
  });

  it('is not announced on the first visit, when the first worker takes over', async () => {
    const page = await openPage({ controlled: false });
    page.takeOver();
    expect(page.readyAppUpdate()).toBeNull();
    page.takeOver();
    expect(page.readyAppUpdate()).not.toBeNull();
  });

  it('a page without service workers (http on the LAN) starts', async () => {
    vi.resetModules();
    const { watchAppUpdates, readyAppUpdate } = await import('./appUpdate');
    watchAppUpdates(() => async () => {}, { worker: undefined, reload: vi.fn() });
    expect(readyAppUpdate()).toBeNull();
  });
});

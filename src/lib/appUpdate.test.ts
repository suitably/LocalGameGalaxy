// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';

type State = 'installing' | 'installed' | 'redundant';

/** A worker that downloads its build; `finish` ends the download. */
function newWorker() {
  let changed = () => {};
  const worker = {
    state: 'installing' as State,
    addEventListener: (_type: string, listener: () => void) => {
      changed = listener;
    },
    finish(state: State) {
      worker.state = state;
      changed();
    },
  };
  return worker;
}
type Worker = ReturnType<typeof newWorker>;

/** The page side of a service worker update; the real worker is covered by `e2e:app-update`. */
async function openPage({ controlled = true, registered = true, serviceWorkers = true } = {}) {
  vi.resetModules(); // the ready build is kept per page
  const lib = await import('./appUpdate');
  let options: RegisterSWOptions = {};
  let takeOver = () => {};
  const activate = vi.fn(async () => {});
  const reload = vi.fn();
  const registration = {
    active: controlled ? {} : null,
    installing: null as Worker | null,
    waiting: null as Worker | null,
    update: vi.fn(async () => {}),
  };
  const worker = {
    controller: controlled ? ({} as ServiceWorker) : null,
    getRegistration: async () => (registered ? registration : undefined),
    addEventListener: (_type: string, listener: () => void) => {
      takeOver = listener;
    },
  } as unknown as ServiceWorkerContainer;
  lib.watchAppUpdates(
    (o) => {
      options = o;
      return activate;
    },
    { worker: serviceWorkers ? worker : undefined, reload },
  );
  return {
    ...lib,
    activate,
    reload,
    registration,
    downloaded: () => options.onNeedRefresh?.(),
    pluginWantsReload: () => options.onNeedReload?.(),
    takeOver: () => takeOver(),
  };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a new build (#1456)', () => {
  it('is announced and neither activated nor loaded by itself', async () => {
    const page = await openPage();
    const heard = vi.fn();
    page.onAppUpdate(heard);
    page.downloaded();
    expect(heard).toHaveBeenCalledOnce();
    expect(page.readyAppUpdate()).not.toBeNull();
    expect(page.activate).not.toHaveBeenCalled();
    expect(page.reload).not.toHaveBeenCalled();
  });

  it('is loaded once its worker took over when the user asked for it', async () => {
    const page = await openPage();
    page.downloaded();
    page.readyAppUpdate()?.load();
    expect(page.activate).toHaveBeenCalledOnce();
    expect(page.reload).not.toHaveBeenCalled();
    page.takeOver();
    expect(page.reload).toHaveBeenCalledOnce();
  });

  it('loaded by another tab does not reload this one', async () => {
    const page = await openPage();
    page.takeOver();
    page.pluginWantsReload();
    expect(page.reload).not.toHaveBeenCalled();
    page.readyAppUpdate()?.load();
    expect(page.reload).toHaveBeenCalledOnce();
  });

  it('is not announced on the first visit, when the first worker takes over', async () => {
    const page = await openPage({ controlled: false });
    page.takeOver();
    expect(page.readyAppUpdate()).toBeNull();
    page.takeOver();
    expect(page.readyAppUpdate()).not.toBeNull();
  });

  it('a page without service workers (http on the LAN) starts', async () => {
    const page = await openPage({ serviceWorkers: false });
    expect(page.readyAppUpdate()).toBeNull();
  });
});

describe('looking for a new build on request (#2500)', () => {
  it('says so when there is none', async () => {
    const page = await openPage();
    expect(await page.findAppUpdate()).toBeNull();
    expect(page.registration.update).toHaveBeenCalledOnce();
  });

  it('waits for the download, then offers it', async () => {
    const page = await openPage();
    const worker = newWorker();
    page.registration.update.mockImplementation(async () => {
      page.registration.installing = worker;
    });
    const onDownload = vi.fn();
    const found = page.findAppUpdate(onDownload);
    await vi.waitFor(() => expect(onDownload).toHaveBeenCalledOnce());
    page.registration.waiting = worker;
    worker.finish('installed');
    (await found)?.load();
    expect(page.activate).toHaveBeenCalledOnce();
    page.takeOver();
    expect(page.reload).toHaveBeenCalledOnce();
  });

  it('fails offline and when the download breaks off', async () => {
    const page = await openPage();
    page.registration.update.mockRejectedValueOnce(new TypeError('offline'));
    await expect(page.findAppUpdate()).rejects.toThrow('offline');
    const worker = newWorker();
    page.registration.installing = worker;
    const found = page.findAppUpdate(() => queueMicrotask(() => worker.finish('redundant')));
    await expect(found).rejects.toThrow('not installed');
  });

  it('offers a build that was downloaded before, also offline', async () => {
    const page = await openPage();
    page.registration.waiting = newWorker();
    page.registration.update.mockRejectedValueOnce(new TypeError('offline'));
    expect(await page.findAppUpdate()).not.toBeNull();
  });

  it('offers the build another tab has loaded', async () => {
    const page = await openPage();
    page.takeOver();
    (await page.findAppUpdate())?.load();
    expect(page.reload).toHaveBeenCalledOnce();
  });

  it.each([{ serviceWorkers: false }, { registered: false }])(
    'reloads a page without a worker only while the server answers (%o)',
    async (setup) => {
      const page = await openPage(setup);
      const fetch = vi.fn(async () => new Response(''));
      vi.stubGlobal('fetch', fetch);
      (await page.findAppUpdate())?.load();
      expect(page.reload).toHaveBeenCalledOnce();
      fetch.mockRejectedValueOnce(new TypeError('offline'));
      await expect(page.findAppUpdate()).rejects.toThrow('offline');
    },
  );
});

it('a page that comes back into view looks for a new build, at most once an hour (#2500)', async () => {
  vi.useFakeTimers();
  const page = await openPage();
  const comeBack = async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
  };
  await comeBack();
  expect(page.registration.update).not.toHaveBeenCalled();
  vi.advanceTimersByTime(page.RETURN_CHECK_MS);
  await comeBack();
  await comeBack();
  expect(page.registration.update).toHaveBeenCalledOnce();
});

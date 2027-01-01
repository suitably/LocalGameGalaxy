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

  it('a page without a worker knows its own build by the entry script and the version', async () => {
    const page = await openPage({ registered: false });
    const script = document.head.appendChild(document.createElement('script'));
    script.type = 'module';
    script.setAttribute('src', '/assets/index-one.js');
    const meta = document.head.appendChild(document.createElement('meta'));
    meta.name = 'app-version';
    meta.content = '1.6.0+57 (ab12cd34)';
    const html = (name: string, version = meta.content) =>
      new Response(
        `<meta name="app-version" content="${version}">` +
          `<script type="module" crossorigin src="/assets/${name}.js"></script>`,
      );
    const fetch = vi.fn(async () => html('index-one'));
    vi.stubGlobal('fetch', fetch);
    try {
      expect(await page.findAppUpdate()).toBeNull();
      fetch.mockResolvedValueOnce(html('index-two'));
      expect(await page.findAppUpdate()).not.toBeNull();
      // A deploy that changed nothing in the entry script (#2593)
      fetch.mockResolvedValueOnce(html('index-one', '1.6.0+58 (cd34ab12)'));
      expect(await page.findAppUpdate()).not.toBeNull();
    } finally {
      script.remove();
      meta.remove();
    }
  });
});

describe('looking by itself while the page stays open (#2500)', () => {
  let visibility: DocumentVisibilityState = 'visible';
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const show = async (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
    await pass(0);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });
  afterEach(() => vi.restoreAllMocks());

  it('looks when the page comes back into view, not twice within a minute', async () => {
    const page = await openPage();
    await show('hidden');
    await show('visible');
    expect(page.registration.update).not.toHaveBeenCalled();
    await pass(page.RETURN_CHECK_MS);
    await show('hidden');
    expect(page.registration.update).not.toHaveBeenCalled();
    await show('visible');
    await show('visible');
    expect(page.registration.update).toHaveBeenCalledOnce();
  });

  it('looks once an hour while the page is in view', async () => {
    const page = await openPage();
    await pass(page.OPEN_CHECK_MS - 1);
    expect(page.registration.update).not.toHaveBeenCalled();
    await pass(1);
    expect(page.registration.update).toHaveBeenCalledOnce();
    await pass(page.OPEN_CHECK_MS);
    expect(page.registration.update).toHaveBeenCalledTimes(2);
    await show('hidden');
    await pass(page.OPEN_CHECK_MS);
    expect(page.registration.update).toHaveBeenCalledTimes(2);
  });
});

// @vitest-environment happy-dom
/**
 * #2268: every way to store something on the server says which images are missing in it. The server
 * is a stub of `fetch`: it no longer has the files whose name starts with "gone".
 */
import 'fake-indexeddb/auto';
import { act, useEffect } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotifyContext } from '../../../../hooks/notifyContextCore';
import { realTexts } from '../../../../lib/testing/deleteQuestion';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { saveTabletopGame } from '../../logic/tabletopStorage';
import { useGameManager } from '../useGameManager';
import { useTableSaves } from '../useTableSaves';
import { useWorkshopImport } from '../useWorkshopImport';

const BASE = 'http://192.168.1.5:3000';
const ID = '0123456789abcdef';
vi.mock('../../../../lib/companion/companionSettings', async (original) => ({
  ...(await original<object>()),
  companionConnection: () => ({ url: BASE, token: '' }),
  getHelperUrl: () => BASE,
  getHelperBaseUrl: () => BASE,
}));
vi.mock('../useTabletopGames', () => {
  const server = { games: [], serverConnected: true, reload: () => Promise.resolve() };
  return { useTabletopGames: () => server };
});
const imported = vi.hoisted(() => ({ game: null as unknown }));
vi.mock('../../logic/steamWorkshopApi', async (original) => ({
  ...(await original<object>()),
  fetchWorkshopDetails: async () => ({ id: '2912345678', title: 'Workshop game' }),
  downloadWorkshopMod: async () => ({ SaveName: 'Workshop game', ObjectStates: [] }),
}));
vi.mock('../../logic/ttsParser', () => ({ parseTtsSaveFile: () => imported.game }));

const table = (...files: string[]) =>
  validateAndSanitizeGame({
    id: ID,
    name: 'Table',
    widgets: Object.fromEntries(
      files.map((file) => [
        file,
        {
          id: file,
          type: 'token',
          image: `${BASE}/tabletop/media?path=${encodeURIComponent(`/games/x/${file}`)}&token=secret`,
        },
      ]),
    ),
  } as never);

const stored: string[] = [];
const notify = vi.fn();
const show = mountForTests();

/** Runs `useIt` under a toast provider; the result always holds what it last returned. */
const run = async <T,>(useIt: () => T) => {
  const result = { current: null as T };
  function Host() {
    const value = useIt();
    useEffect(() => {
      result.current = value;
    });
    return null;
  }
  await show(
    <NotifyContext.Provider value={notify}>
      <Host />
    </NotifyContext.Provider>,
  );
  return result;
};

beforeEach(async () => {
  await realTexts('en');
  stored.length = 0;
  notify.mockReset();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes('/tabletop/media')) {
      return url.includes('gone')
        ? new Response('Access Denied or File Not Found', { status: 403 })
        : new Response('image');
    }
    if (typeof init?.body === 'string') stored.push(init.body);
    return Response.json({ id: ID, name: 'Table', saves: [], permissions: {} });
  });
});
afterEach(() => vi.restoreAllMocks());

const saves = (...files: string[]) =>
  run(() => useTableSaves(table(...files), 'server', () => undefined, true));

const WAYS: [string, () => Promise<unknown>][] = [
  [
    'a table state',
    async () => {
      const hook = await saves('good.png', 'gone.png');
      await act(() => hook.current.save('server', 'Friday'));
    },
  ],
  [
    'a default template',
    async () => {
      const hook = await saves('good.png', 'gone.png');
      await act(() => hook.current.saveTemplate());
    },
  ],
  [
    'a game of this device',
    async () => {
      await saveTabletopGame(table('good.png', 'gone.png'));
      const hook = await run(() => useGameManager(true));
      await act(() => hook.current.saveToServer(ID));
    },
  ],
  [
    'a Workshop import',
    async () => {
      imported.game = table('good.png', 'gone.png');
      const hook = await run(() => useWorkshopImport());
      await act(() => hook.current.loadMeta('2912345678'));
      await act(() => hook.current.importViaServer());
    },
  ],
];

it.each(WAYS)('%s is stored and the missing image named', async (_what, store) => {
  await store();
  expect(notify).toHaveBeenCalledExactlyOnceWith(
    'Saved on the server, but 1 image was not found. (gone.png)',
    'warning',
    undefined,
    { untilClosed: true },
  );
  expect(stored).toHaveLength(1);
  expect(stored[0]).toContain('data:');
  expect(stored[0]).not.toContain('secret');
});

it('names the first three of many', async () => {
  const hook = await saves('gone1.png', 'gone2.png', 'gone3.png', 'gone4.png');
  await act(() => hook.current.save('server', 'Friday'));
  expect(notify.mock.calls[0][0]).toBe(
    'Saved on the server, but 4 images were not found. (gone1.png, gone2.png, gone3.png, …)',
  );
});

it('says nothing when all images are there', async () => {
  const hook = await saves('good.png');
  await act(() => hook.current.save('server', 'Friday'));
  expect(stored).toHaveLength(1);
  expect(notify).not.toHaveBeenCalled();
});

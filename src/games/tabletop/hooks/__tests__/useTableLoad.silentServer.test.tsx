// @vitest-environment happy-dom
/** #2267: a server that takes the connection and never answers must not hold the table for ever. */
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../../lib/companion/companionRequest';
import { setHelperActive, setHelperUrl } from '../../../../lib/companion/companionSettings';
import { silentServer } from '../../../../lib/companion/testing/silentServer';
import { useTableLoad } from '../useTableLoad';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: '3rdParty', init: () => {} },
  };
});
// nothing on this device: the game comes from the server
vi.mock('../../logic/tabletopStorage', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  pruneRoomSessions: async () => {},
  getTabletopSession: async () => null,
  getLocalTemplate: async () => null,
  getTabletopGame: async () => null,
  isServerCopy: async () => false,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
beforeEach(() => {
  vi.useFakeTimers();
  setHelperUrl('http://server:3000');
  setHelperActive(true);
  const silent = silentServer();
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    url.startsWith('http://server') ? silent(url, init) : new Response('', { status: 404 }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

let table: ReturnType<typeof useTableLoad>;
const dispatch = vi.fn();
function Host() {
  const loaded = useTableLoad({
    gameId: 'srv1',
    roomId: null,
    isLocal: true,
    ownsState: true,
    saveKey: 'k',
    dispatch,
  });
  useEffect(() => {
    table = loaded;
  });
  return null;
}

it('says that the server cannot be reached', async () => {
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Host />
      </MemoryRouter>,
    ),
  );
  expect(table).toMatchObject({ loading: true, error: null });
  await act(() => vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS));
  expect(table).toMatchObject({ loading: false, error: 'server.error.offline' });
  act(() => root.unmount());
});

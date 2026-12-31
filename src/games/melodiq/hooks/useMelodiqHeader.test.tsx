// @vitest-environment happy-dom
/**
 * The rules open from Melodiq's header, for the host and on a phone (#2383). Not proven here: the
 * dialog itself (`src/features/party/roomHelp.test.tsx`).
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MenuItem } from '../../../context/headerLayoutContextCore';
import { RouteActiveContext } from '../../../context/routeActiveContext';
import { useMelodiqHeader } from './useMelodiqHeader';

const header = vi.hoisted(() => ({
  items: [] as unknown[],
  setHeader: (_title: unknown, items: unknown[]) => void (header.items = items),
  setCustomHeaderActions: () => {},
}));
const stable = vi.hoisted(() => ({ t: (key: string) => key }));
vi.mock('../../../context/layoutContextCore', () => ({ useLayout: () => header }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => stable,
}));
vi.mock('./useHostRoom', () => ({ useHostRoom: () => null }));
vi.mock('../audio/webRTCContextCore', () => ({
  useWebRTC: () => ({ partyId: null, activeTrackerUrls: [] }),
}));

let root: Root;
let shown: ReturnType<typeof useMelodiqHeader>;
const noop = () => {};
const Game = ({ view, isClient }: { view: string; isClient: boolean }) => {
  const result = useMelodiqHeader({
    currentView: view,
    setCurrentView: noop,
    isClient,
    isTVConnected: false,
    disconnectTV: noop,
    clientRole: 'guest',
  });
  useEffect(() => {
    shown = result;
  });
  return null;
};
const render = (view: string, isClient: boolean, active = true) =>
  act(() =>
    root.render(
      <MemoryRouter>
        <RouteActiveContext.Provider value={active}>
          <Game view={view} isClient={isClient} />
        </RouteActiveContext.Provider>
      </MemoryRouter>,
    ),
  );
const rules = () =>
  (header.items as MenuItem[]).find((item) => item.label === 'common.how_to_play');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  header.items = [];
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it.each([
  ['Home', false],
  ['Home', true],
  ['Session', false],
  ['Session', true],
])('opens and closes the rules (%s, phone: %s)', (view, isClient) => {
  render(view, isClient);
  expect(shown.helpOpen).toBe(false);
  act(() => rules()!.action());
  expect(shown.helpOpen).toBe(true);
  act(() => shown.closeHelp());
  expect(shown.helpOpen).toBe(false);
});

it('leaves header and screen to the page in front while Melodiq is kept alive behind it', () => {
  render('Home', false);
  act(() => rules()!.action());
  render('Home', false, false);
  expect(shown.helpOpen).toBe(false);
  expect(rules()).toBeUndefined();
  render('Home', false);
  expect(shown.helpOpen).toBe(false);
  expect(rules()).toBeDefined();
});

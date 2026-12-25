// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sessionStorageSafe, storage, STORAGE_KEYS } from '../../lib/storage';
import { universalPartyManager, type PartyRoomState } from '../../modules/party';
import { saveStammtische, setAutoOpenStammtisch } from '../party/logic/stammtisch';
import { HubStammtische } from './HubStammtische';

const open = vi.hoisted(() => vi.fn());
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key } }));
vi.mock('../party/hooks/useOpenStammtisch', () => ({ useOpenStammtisch: () => open }));

let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  saveStammtische([{ roomId: 'A', roomKey: null, name: 'Friday', playerId: 'p', savedAt: 1 }]);
  setAutoOpenStammtisch('A');
  sessionStorageSafe.remove(STORAGE_KEYS.STAMMTISCH_AUTO_OPENED);
});
afterEach(() => {
  act(() => root.unmount());
  storage.remove(STORAGE_KEYS.STAMMTISCH_ROOMS);
  storage.remove(STORAGE_KEYS.STAMMTISCH_AUTO_OPEN);
  open.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  { live: null, opens: 1 },
  { live: 'A', opens: 1 },
  { live: 'B', opens: 0 },
])('opens the Stammtisch at the start, unless in another room ($live) (#1582)', (c) => {
  vi.spyOn(universalPartyManager, 'getRoomState').mockReturnValue(
    c.live ? ({ roomId: c.live, players: [] } as unknown as PartyRoomState) : null,
  );
  act(() => root.render(<HubStammtische />));
  expect(open).toHaveBeenCalledTimes(c.opens);
});

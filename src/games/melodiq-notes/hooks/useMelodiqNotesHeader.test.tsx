// @vitest-environment happy-dom
/** The rules open from the header of the Melodiq Notes stage, alone and in a party room (#2383). */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { MenuItem } from '../../../context/headerLayoutContextCore';
import { useMelodiqNotesHeader } from './useMelodiqNotesHeader';

const header = vi.hoisted(() => ({
  items: [] as unknown[],
  setMenuItems: (items: unknown[]) => void (header.items = items),
  setCustomHeaderTitle: () => {},
}));
const stable = vi.hoisted(() => ({ t: (key: string) => key }));
vi.mock('../../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => stable,
}));

const noop = () => {};
const recording = { label: 'recording', icon: null, onOpen: noop };

it.each([undefined, noop])('opens and closes the rules (back to party: %s)', (onBackToParty) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let shown = { helpOpen: false, closeHelp: noop };
  const Stage = () => {
    const result = useMelodiqNotesHeader({
      currentTitle: null,
      currentArtist: null,
      effectiveBpm: 0,
      onOpenSongSelect: noop,
      recording,
      onBackToParty,
    });
    shown = result;
    return null;
  };
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Stage />));
  expect(header.items).toHaveLength(onBackToParty ? 3 : 2);
  act(() =>
    (header.items as MenuItem[]).find((item) => item.label === 'common.how_to_play')!.action(),
  );
  expect(shown.helpOpen).toBe(true);
  act(() => shown.closeHelp());
  expect(shown.helpOpen).toBe(false);
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

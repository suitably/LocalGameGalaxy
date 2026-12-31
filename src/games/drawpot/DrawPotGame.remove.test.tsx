// @vitest-environment happy-dom
/**
 * Removing a pot from "My pots" (#2200): this device may hold the only host key. Real page, real
 * English texts and the real device storage; only `fetch` and the clipboard are replaced, so no
 * pot server is covered.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import i18n from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { createTheme, ThemeProvider } from '@mui/material';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../public/locales/en/translation.json';
import { LayoutProvider } from '../../context/LayoutContext';
import { NotifyContext } from '../../hooks/notifyContextCore';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { DrawPotGame } from './DrawPotGame';
import { loadHistory, loadHosted, saveHosted, type HostedPot } from './logic/localStore';

const DAY = 86_400_000;
const pot = (over: Partial<HostedPot> = {}): HostedPot => ({
  id: 'abc123def4',
  adminKey: 'k'.repeat(32),
  title: 'Team draw & more',
  mode: 'pot',
  createdAt: Date.now() - DAY,
  expiresAt: Date.now() + 59 * DAY,
  ...over,
});

const i18nEn = i18n.createInstance();
const notify = vi.fn();
const fetchMock = vi.fn();
const writeText = vi.fn();
let root: Root;

const answer = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue({ ok: status < 400, status, json: async () => body });

const Address = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};

async function openPage() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18nEn}>
        <NotifyContext.Provider value={notify}>
          <ThemeProvider theme={createTheme()}>
            <MemoryRouter>
              <LayoutProvider>
                <DrawPotGame />
                <Address />
              </LayoutProvider>
            </MemoryRouter>
          </ThemeProvider>
        </NotifyContext.Provider>
      </I18nextProvider>,
    ),
  );
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const click = (el: HTMLElement | null | undefined) =>
  act(async () => {
    if (!el) throw new Error('nothing to click');
    el.click();
  });
const press = (text: string) =>
  click([...(dialog()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === text));
const askToRemove = (label = 'Remove from list') =>
  click(document.querySelector<HTMLElement>(`button[aria-label="${label}"]`));

beforeEach(async () => {
  await i18nEn.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText } as unknown as Clipboard);
  writeText.mockResolvedValue(undefined);
  storage.clear();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('removing a hosted pot that is still online', () => {
  beforeEach(async () => {
    saveHosted(pot());
    await openPage();
    await askToRemove();
  });

  it('names the pot and says that only the host link still manages it', () => {
    expect(dialog()?.textContent).toContain('Without the host link');
    expect(dialog()?.textContent).toContain('“Team draw & more”');
    expect(dialog()?.textContent).not.toContain('This only removes it from this device');
  });

  it('copies the host link with its key and keeps the pot', async () => {
    await press('Copy host link');
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining(`/games/drawpot/admin/abc123def4#key=${'k'.repeat(32)}`),
    );
    expect(dialog()?.textContent).toContain('Copied');
    expect(loadHosted()).toHaveLength(1);
  });

  it('shows the host link when the clipboard is not available', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    await press('Copy host link');
    expect(dialog()?.querySelector('input')?.value).toContain('#key=');
  });

  it('removes only the entry on this device', async () => {
    await press('Remove from list');
    expect(loadHosted()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it('deletes the pot from the server after a second question', async () => {
    answer(200, { ok: true });
    await press('Delete pot');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain('Delete the pot?');

    await press('Delete pot');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/drawpot/abc123def4'),
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({ 'X-Admin-Key': 'k'.repeat(32) }),
      }),
    );
    expect(loadHosted()).toEqual([]);
    expect(notify).toHaveBeenCalledWith('“Team draw & more” was deleted.', 'success');
  });

  it('counts a pot the server no longer has as deleted', async () => {
    answer(404, { error: 'not_found' });
    await press('Delete pot');
    await press('Delete pot');
    expect(loadHosted()).toEqual([]);
  });

  it.each([
    ['network', 'nothing answers', () => fetchMock.mockRejectedValue(new TypeError('offline'))],
    ['unavailable', 'something else than the pot server answers', () => answer(200, {})],
  ] as const)('keeps the pot and its key (%s): %s', async (error, _, serverFails) => {
    serverFails();
    await press('Delete pot');
    await press('Delete pot');
    expect(loadHosted()).toHaveLength(1);
    expect(notify).toHaveBeenCalledWith(en.drawpot.errors[error], 'error');
  });
});

it('deletes a pot on the server it is stored on', async () => {
  answer(200, { ok: true });
  saveHosted(pot({ server: 'https://games.example' }));
  await openPage();
  await askToRemove();
  await press('Delete pot');
  await press('Delete pot');
  expect(fetchMock.mock.calls[0][0]).toBe('https://games.example/api/drawpot/abc123def4');
});

it('keeps the short text for an expired pot', async () => {
  saveHosted(pot({ expiresAt: Date.now() - DAY }));
  await openPage();
  await askToRemove();
  expect(dialog()?.textContent).toContain('This only removes it from this device');
  expect(dialog()?.textContent).not.toContain('host link');
  await press('Remove from list');
  expect(loadHosted()).toEqual([]);
});

it('keeps the short text for my draws', async () => {
  storage.setJson(STORAGE_KEYS.DRAWPOT_HISTORY, [
    { potId: 'p1', title: 'Other pot', mode: 'pot', draws: [], lastSeen: 1 },
  ]);
  await openPage();
  await askToRemove('Remove from history');
  expect(dialog()?.textContent).toContain('This only removes it from this device');
  await press('Remove from history');
  expect(loadHistory()).toEqual([]);
});

it('removes my draws only of the server they were made on', async () => {
  const draw = { at: 1, entryId: '0', label: 'A', participantId: 'p' };
  const cloud = { potId: 'p1', title: 'Pot', mode: 'pot', draws: [draw], lastSeen: 2 };
  const other = { ...cloud, server: 'https://games.example', lastSeen: 1 };
  storage.setJson(STORAGE_KEYS.DRAWPOT_HISTORY, [cloud, other]);
  await openPage();
  await askToRemove('Remove from history');
  await press('Remove from history');
  expect(loadHistory()).toEqual([other]);
});

it('removes and deletes a hosted pot only on the server of the tapped entry', async () => {
  answer(200, { ok: true });
  const cloud = pot({ adminKey: 'c'.repeat(32) });
  const games = pot({ server: 'https://games.example' });
  const other = pot({ server: 'https://other.example' });
  storage.setJson(STORAGE_KEYS.DRAWPOT_HOSTED, [cloud, games, other]);
  await openPage();
  const removeSecond = () =>
    click(document.querySelectorAll<HTMLElement>('button[aria-label="Remove from list"]')[1]);

  await removeSecond();
  await press('Delete pot');
  await press('Delete pot');
  expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
    'https://games.example/api/drawpot/abc123def4',
  ]);
  expect(loadHosted()).toEqual([cloud, other]);

  await removeSecond();
  await press('Remove from list');
  expect(loadHosted()).toEqual([cloud]);
});

it('opens a hosted pot on the server of the tapped entry', async () => {
  saveHosted(pot({ title: 'Second', server: 'https://games.example' }));
  storage.setJson(STORAGE_KEYS.DRAWPOT_HOSTED, [pot({ title: 'First' }), ...loadHosted()]);
  await openPage();
  await click(
    [...document.querySelectorAll<HTMLElement>('.MuiListItemButton-root')].find((b) =>
      b.textContent?.includes('Second'),
    ),
  );
  expect(document.querySelector('output')?.textContent).toBe(
    '/games/drawpot/admin/abc123def4?server=https%3A%2F%2Fgames.example',
  );
});

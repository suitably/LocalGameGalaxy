// @vitest-environment happy-dom
/**
 * The same pot id on two servers is two pots for the host too (#2350): every participant knows a
 * pot's id and can send its host a link with another `?server=`, which must neither get the stored
 * host key nor replace or remove it. Only `fetch` is replaced, so no pot server is covered.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LayoutProvider } from '../../context/LayoutContext';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { DrawPotAdmin } from './DrawPotAdmin';
import type { DrawPotAdminView } from './logic/api';
import { loadHosted, saveHosted, type HostedPot } from './logic/localStore';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const COMPANION = 'https://pots.example';
const SERVERS: [string, string | undefined, string | undefined][] = [
  ['the cloud', undefined, COMPANION],
  ['a companion server', COMPANION, undefined],
];
const hostedOn = (server: string | undefined, adminKey: string): HostedPot => ({
  id: 'potOne',
  ...(server && { server }),
  adminKey,
  title: 'Pot',
  mode: 'pot',
  createdAt: 1,
  expiresAt: 2,
});
const VIEW: DrawPotAdminView = {
  id: 'potOne',
  title: 'Pot',
  description: '',
  settings: {
    mode: 'pot',
    removeDrawn: true,
    maxDrawsPerParticipant: 1,
    hostSeesResults: false,
    showEntries: false,
  },
  closed: false,
  createdAt: 1,
  expiresAt: 2,
  totalEntries: 0,
  remainingCount: 0,
  drawsLeft: 0,
  myDraws: [],
  drawCount: 0,
  participantCount: 0,
  entries: [],
  draws: [],
};

/** Every request to a pot server: method, server and the host key it named. */
let asked: [string, string, string | null][];
/** The status every server answers with. */
let status: number;
let root: Root;

const fakeFetch = async (input: string, init: RequestInit = {}) => {
  // the app also loads its texts with fetch, at a moment of its own
  if (!input.includes('/api/drawpot')) return new Response(null, { status: 404 });
  const server = new URL(input, 'http://x').origin === COMPANION ? COMPANION : 'cloud';
  asked.push([init.method ?? 'GET', server, new Headers(init.headers).get('X-Admin-Key')]);
  const done = init.method === 'DELETE' ? { ok: true } : VIEW;
  const body = status < 400 ? done : { error: 'not_found' };
  return { ok: status < 400, status, json: async () => body } as Response;
};

/** Opens the host page from a link; `server` is the text after `?server=`. */
async function openLink(server: string | undefined, key?: string) {
  const query = server ? `?server=${encodeURIComponent(server)}` : '';
  const link = `/games/drawpot/admin/potOne${query}${key ? `#key=${key}` : ''}`;
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[link]}>
        <LayoutProvider>
          <Routes>
            <Route path="/games/drawpot/admin/:potId" element={<DrawPotAdmin />} />
            <Route path="/games/drawpot" element="home" />
          </Routes>
        </LayoutProvider>
      </MemoryRouter>,
    ),
  );
}
const press = (label: string) =>
  act(async () => {
    const found = [...document.querySelectorAll('button')].filter((b) => b.textContent === label);
    if (found.length === 0) throw new Error(`no button ${label}`);
    found[found.length - 1].click(); // the dialog comes after the page
  });
const keys = () => loadHosted().map((p) => [p.server, p.adminKey]);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fakeFetch);
  storage.clear();
  asked = [];
  status = 200;
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

it.each(SERVERS)('sends the host key of a pot on %s to no other server', async (_, a, b) => {
  saveHosted(hostedOn(a, 'real'));
  await openLink(b);
  expect(asked).toEqual([]);
  expect(document.body.textContent).toContain('drawpot.admin.noKey');
});

it.each(SERVERS)('a host link to another server keeps the pot on %s', async (_, a, b) => {
  saveHosted(hostedOn(a, 'real'));
  await openLink(b, 'other');
  expect(asked).toEqual([['GET', b ?? 'cloud', 'other']]);
  expect(keys()).toEqual([
    [b, 'other'],
    [a, 'real'],
  ]);
});

it.each(SERVERS)('forgetting a pot elsewhere keeps the one on %s', async (_, a, b) => {
  saveHosted(hostedOn(a, 'real'));
  status = 404;
  await openLink(b, 'other');
  await press('drawpot.admin.forget');
  await press('drawpot.admin.forgetConfirm');
  expect(document.body.textContent).toBe('home');
  expect(keys()).toEqual([[a, 'real']]);
});

it.each(SERVERS)('deleting a pot elsewhere keeps the one on %s', async (_, a, b) => {
  saveHosted(hostedOn(a, 'real'));
  await openLink(b, 'other');
  await press('drawpot.admin.delete');
  await press('drawpot.admin.delete');
  expect(asked[asked.length - 1]).toEqual(['DELETE', b ?? 'cloud', 'other']);
  expect(keys()).toEqual([[a, 'real']]);
});

it.each(SERVERS)('opens a pot an earlier version stored for %s', async (_, a) => {
  storage.set(STORAGE_KEYS.DRAWPOT_HOSTED, JSON.stringify([hostedOn(a, 'real')]));
  await openLink(a);
  expect(asked).toEqual([['GET', a ?? 'cloud', 'real']]);
  expect(document.body.textContent).toContain('drawpot.admin.hostLink');
});

it('finds a pot whose server was stored as the host typed it', async () => {
  const typed = 'HTTPS://Pots.example:443';
  storage.set(STORAGE_KEYS.DRAWPOT_HOSTED, JSON.stringify([hostedOn(typed, 'real')]));
  await openLink(typed);
  expect(asked).toEqual([['GET', COMPANION, 'real']]);
  await press('drawpot.admin.delete');
  await press('drawpot.admin.delete');
  expect(loadHosted()).toEqual([]);
});

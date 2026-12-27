// @vitest-environment happy-dom
/**
 * Which id a draw pot gets to know (#2216): one that only this pot's server ever sees, unless the
 * device drew here before with its device id. The real page runs on the real pot rules (`applyOp`);
 * only `fetch` is replaced, so no HTTP layer and no real storage backend is covered.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  applyOp,
  createState,
  validateCreateInput,
  type DrawPotOp,
} from '../../../server/src/plugins/drawpot/core/logic';
import type { DrawPotSettings, DrawPotState } from '../../../server/src/plugins/drawpot/core/types';
import { TitleProvider } from '../../context/TitleContext';
import { getDeviceId } from '../../lib/deviceIdentity';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { DrawPotParticipant } from './DrawPotParticipant';
import { removeHistory, saveHistory } from './logic/localStore';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

/** Pots by `<origin> <pot id>`; the cloud's origin is that of the page or the public site. */
let pots: Map<string, DrawPotState>;
let now: number;
/** Every request: where it went and the participant id it named. */
let asked: { server: string; participantId: string }[];
let loseNextAnswer: boolean;
let root: Root | null = null;

const COMPANION = 'https://pots.example';
const keyOf = (potId: string, server = 'cloud') => `${server} ${potId}`;

function run(key: string, op: DrawPotOp) {
  const res = applyOp(pots.get(key) ?? null, op, ++now, () => 0);
  if (res.next) pots.set(key, res.next);
  return res;
}

const fakeFetch = async (input: string, init: RequestInit = {}) => {
  const url = new URL(input, 'http://x');
  const server = url.origin === COMPANION ? COMPANION : 'cloud';
  const potId = url.pathname.split('/')[3];
  const op: DrawPotOp =
    init.method === 'POST'
      ? { op: 'draw', ...JSON.parse(String(init.body)) }
      : { op: 'view', participantId: url.searchParams.get('participant') ?? '' };
  if ('participantId' in op) asked.push({ server, participantId: op.participantId ?? '' });
  const res = run(keyOf(potId, server), op);
  if (op.op === 'draw' && loseNextAnswer) {
    loseNextAnswer = false;
    throw new TypeError('connection lost');
  }
  return { ok: res.status < 400, status: res.status, json: async () => res.body } as Response;
};

function createPot(potId: string, settings: Partial<DrawPotSettings> = {}, server?: string) {
  const input = validateCreateInput({ title: 'Pot', entries: ['A', 'B', 'C', 'D'], settings });
  if (typeof input === 'string') throw new Error(input);
  pots.set(
    keyOf(potId, server),
    createState(potId, input, 'hash', now, () => 0),
  );
}
const draws = (potId: string, server?: string) => pots.get(keyOf(potId, server))?.draws ?? [];

/** A draw made by an app version that named the device id; `remembered`: with its local history. */
function drawnBefore(potId: string, remembered: boolean) {
  run(keyOf(potId), { op: 'draw', participantId: getDeviceId() });
  if (remembered) saveHistory({ potId, title: 'Pot', mode: 'pot', draws: draws(potId) });
}

function closePage() {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
}
async function openPage(potId: string, server?: string) {
  if (root) closePage();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root?.render(
      <MemoryRouter initialEntries={[`/p/${potId}${server ? `?server=${server}` : ''}`]}>
        <TitleProvider>
          <Routes>
            <Route path="/p/:potId" element={<DrawPotParticipant />} />
          </Routes>
        </TitleProvider>
      </MemoryRouter>,
    ),
  );
}
const drawButton = () =>
  [...document.querySelectorAll('button')].find((b) =>
    /^drawpot\.participant\.draw(Again)?$/.test(b.textContent ?? ''),
  );
const tapDraw = () =>
  act(async () => {
    const button = drawButton();
    if (!button) throw new Error('no draw button');
    button.click();
  });
const listed = () =>
  [...document.querySelectorAll('li .MuiListItemText-primary')].map((e) => e.textContent);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fakeFetch);
  storage.clear();
  pots = new Map();
  now = 1000;
  asked = [];
  loseNextAnswer = false;
});
afterEach(() => {
  closePage();
  vi.unstubAllGlobals();
});

it('the device id other players know does not open the draws', async () => {
  createPot('potOne');
  const deviceId = getDeviceId();
  await openPage('potOne');
  await tapDraw();

  expect(draws('potOne')).toHaveLength(1);
  const view = run(keyOf('potOne'), { op: 'view', participantId: deviceId }).body;
  expect(view).toMatchObject({ myDraws: [] });
});

it('keeps the id of a pot and uses another one for every pot', async () => {
  createPot('potOne', { maxDrawsPerParticipant: 2 });
  createPot('potTwo');
  await openPage('potOne');
  await tapDraw();
  await openPage('potTwo');
  await tapDraw();
  await openPage('potOne');
  expect(listed()).toHaveLength(1);
  await tapDraw();

  const [first, second] = draws('potOne').map((d) => d.participantId);
  expect(second).toBe(first);
  expect(draws('potTwo')[0].participantId).not.toBe(first);
});

it('a device without a device id neither creates nor sends one', async () => {
  createPot('potOne');
  await openPage('potOne');
  await tapDraw();

  expect(storage.get(STORAGE_KEYS.DEVICE_ID)).toBe('');
  expect(new Set(asked.map((a) => a.participantId)).size).toBe(1);
});

it('a pot of the same name on another server does not learn the id', async () => {
  createPot('potOne');
  createPot('potOne', {}, COMPANION);
  await openPage('potOne');
  await tapDraw();
  asked = [];
  await openPage('potOne', COMPANION);

  expect(asked.map((a) => a.server)).toEqual([COMPANION]);
  expect(asked[0].participantId).not.toBe(draws('potOne')[0].participantId);
});

it.each([
  ['with its stored draws', true],
  ['without local history', false],
])('who drew before keeps the result and gets no second draw, %s', async (_, remembered) => {
  createPot('potOne');
  drawnBefore('potOne', remembered);
  for (let visit = 0; visit < 2; visit++) {
    await openPage('potOne');
    expect(listed()).toEqual([draws('potOne')[0].label]);
    expect(drawButton()).toBeUndefined();
  }
  expect(draws('potOne')).toHaveLength(1);
});

it('counts earlier draws towards a limit of several draws', async () => {
  createPot('potOne', { maxDrawsPerParticipant: 2 });
  drawnBefore('potOne', true);
  await openPage('potOne');
  await tapDraw();

  expect(listed()).toHaveLength(1); // the new draw is on show, the earlier one in the list
  expect(drawButton()).toBeUndefined();
  expect(new Set(draws('potOne').map((d) => d.participantId)).size).toBe(1);
});

it('asks with the device id only once when it never drew here', async () => {
  createPot('potOne');
  const deviceId = getDeviceId();
  await openPage('potOne');
  await openPage('potOne');
  expect(asked.map((a) => a.participantId === deviceId)).toEqual([true, false]);
});

it('gives up the device id once the host has reset the pot', async () => {
  createPot('potOne');
  drawnBefore('potOne', true);
  run(keyOf('potOne'), { op: 'admin-action', adminKeyHash: 'hash', action: 'reset' });
  await openPage('potOne');
  expect(document.body.textContent).toContain('drawpot.participant.resetDrawAgain');
  await tapDraw();

  expect(draws('potOne')).toHaveLength(1);
  expect(draws('potOne')[0].participantId).not.toBe(getDeviceId());
});

it('finds a draw again whose answer was lost when the page closed', async () => {
  createPot('potOne');
  await openPage('potOne');
  loseNextAnswer = true;
  await tapDraw();
  await openPage('potOne');

  expect(listed()).toEqual([draws('potOne')[0].label]);
  expect(drawButton()).toBeUndefined();
});

it('removing the pot from the own list does not allow a second draw', async () => {
  createPot('potOne');
  await openPage('potOne');
  await tapDraw();
  closePage();
  removeHistory('potOne');
  await openPage('potOne');

  expect(listed()).toEqual([draws('potOne')[0].label]);
  expect(drawButton()).toBeUndefined();
});

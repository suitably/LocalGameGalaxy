/**
 * The real participant page on the real pot rules (`applyOp`) for tests; only `fetch` is replaced,
 * so no HTTP layer and no real storage backend is covered.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import {
  applyOp,
  createState,
  validateCreateInput,
  type DrawPotOp,
} from '../../../../server/src/plugins/drawpot/core/logic';
import type {
  DrawPotSettings,
  DrawPotState,
} from '../../../../server/src/plugins/drawpot/core/types';
import { TitleProvider } from '../../../context/TitleContext';
import { getDeviceId } from '../../../lib/deviceIdentity';
import { storage } from '../../../lib/storage';
import { DrawPotParticipant } from '../DrawPotParticipant';
import { saveHistory } from '../logic/localStore';

/** Pots by `<origin> <pot id>`; the cloud's origin is that of the page or the public site. */
let pots: Map<string, DrawPotState>;
/** What a test sets and reads; new for each test. */
export const world = {
  now: 0,
  /** Every request: where it went and the participant id it named ('' = none). */
  asked: [] as { server: string; participantId: string }[],
  loseNextAnswer: false,
};
let root: Root | null = null;

export const COMPANION = 'https://pots.example';
export const keyOf = (potId: string, server = 'cloud') => `${server} ${potId}`;

export function run(key: string, op: DrawPotOp) {
  const res = applyOp(pots.get(key) ?? null, op, ++world.now, () => 0);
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
  if ('participantId' in op) world.asked.push({ server, participantId: op.participantId ?? '' });
  const res = run(keyOf(potId, server), op);
  if (op.op === 'draw' && world.loseNextAnswer) {
    world.loseNextAnswer = false;
    throw new TypeError('connection lost');
  }
  return { ok: res.status < 400, status: res.status, json: async () => res.body } as Response;
};

export function createPot(potId: string, settings: Partial<DrawPotSettings> = {}, server?: string) {
  const input = validateCreateInput({ title: 'Pot', entries: ['A', 'B', 'C', 'D'], settings });
  if (typeof input === 'string') throw new Error(input);
  pots.set(
    keyOf(potId, server),
    createState(potId, input, 'hash', world.now, () => 0),
  );
}
export const draws = (potId: string, server?: string) =>
  pots.get(keyOf(potId, server))?.draws ?? [];

/** A draw made by an app version that named the device id; `remembered`: with its local history. */
export function drawnBefore(potId: string, remembered: boolean, server?: string) {
  run(keyOf(potId, server), { op: 'draw', participantId: getDeviceId() });
  if (remembered)
    saveHistory({ potId, server, title: 'Pot', mode: 'pot', draws: draws(potId, server) });
}
export const askedWithDeviceId = () => world.asked.filter((a) => a.participantId === getDeviceId());

export function closePage() {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
}
export async function openPage(potId: string, server?: string) {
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
export const drawButton = () =>
  [...document.querySelectorAll('button')].find((b) =>
    /^drawpot\.participant\.draw(Again)?$/.test(b.textContent ?? ''),
  );
export const tapDraw = () =>
  act(async () => {
    const button = drawButton();
    if (!button) throw new Error('no draw button');
    button.click();
  });
export const listed = () =>
  [...document.querySelectorAll('li .MuiListItemText-primary')].map((e) => e.textContent);

/** Fresh storage, pots and page for every test of the file that calls it. */
export function freshWorldPerTest() {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', fakeFetch);
    storage.clear();
    pots = new Map();
    Object.assign(world, { now: 1000, asked: [], loseNextAnswer: false });
  });
  afterEach(() => {
    closePage();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
}

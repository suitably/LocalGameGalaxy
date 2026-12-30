// @vitest-environment happy-dom
/**
 * The host resets a pot after this device drew (#1293). The real page runs on the real pot rules
 * (`applyOp`); only `fetch` is replaced, so no HTTP layer and no real storage backend is covered.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyOp,
  createState,
  validateCreateInput,
  type DrawPotOp,
  type RandomInt,
} from '../../../server/src/plugins/drawpot/core/logic';
import type {
  DrawPotSettings,
  DrawPotState,
  DrawRecord,
} from '../../../server/src/plugins/drawpot/core/types';
import { LayoutProvider } from '../../context/LayoutContext';
import { storage } from '../../lib/storage';
import { DrawPotParticipant } from './DrawPotParticipant';
import { findHistory } from './logic/localStore';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const NAMES = ['Anna', 'Ben', 'Cleo', 'Dave'];
const RESET_NOTICE = 'drawpot.participant.resetDrawAgain';
/** `resetPot` changes it so that Anna's new partner differs from the old one. */
let rand: RandomInt;
let now: number;
let state: DrawPotState;
let online: boolean;
/** Set: answers to `GET` wait here until released. */
let heldViews: (() => void)[] | null;
let root: Root | null = null;

function run(op: DrawPotOp) {
  const res = applyOp(state, op, ++now, rand);
  if (res.next) state = res.next;
  return res;
}

const fakeFetch = async (url: string, init: RequestInit = {}) => {
  if (!online) throw new TypeError('offline');
  const isDraw = init.method === 'POST';
  const res = isDraw
    ? run({ op: 'draw', ...JSON.parse(String(init.body)) })
    : run({
        op: 'view',
        participantId: new URL(url, 'http://x').searchParams.get('participant') ?? '',
      });
  if (!isDraw && heldViews) await new Promise<void>((resolve) => heldViews?.push(resolve));
  return { ok: res.status < 400, status: res.status, json: async () => res.body } as Response;
};

function createPot(settings: Partial<DrawPotSettings>) {
  const input = validateCreateInput({ title: 'Pot', entries: NAMES, settings });
  if (typeof input === 'string') throw new Error(input);
  state = createState('abc123', input, 'hash', now, rand);
}

function resetPot() {
  rand = (n) => (n === 2 ? 1 : 0);
  run({ op: 'admin-action', adminKeyHash: 'hash', action: 'reset' });
}

async function openPage() {
  if (root) act(() => root?.unmount());
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root?.render(
      <MemoryRouter initialEntries={['/p/abc123']}>
        <LayoutProvider>
          <Routes>
            <Route path="/p/:potId" element={<DrawPotParticipant />} />
          </Routes>
        </LayoutProvider>
      </MemoryRouter>,
    ),
  );
}

const page = () => document.body.textContent ?? '';
const byText = (selector: string, text: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.textContent === text);
const drawButton = () =>
  byText('button', 'drawpot.participant.draw') ?? byText('button', 'drawpot.participant.drawAgain');
const click = (el: HTMLElement | undefined) =>
  act(async () => {
    if (!el) throw new Error('nothing to click');
    el.click();
  });
const pickName = (name: string) => click(byText('[role="radio"]', name));
/** Labels in the list of this device's draws. */
const listed = () =>
  [...document.querySelectorAll('li .MuiListItemText-primary')].map((e) => e.textContent);
const serverDraws = (): DrawRecord[] => state.draws;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fakeFetch);
  storage.clear();
  rand = () => 0;
  now = 1000;
  online = true;
  heldViews = null;
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('secret santa after a reset', () => {
  beforeEach(async () => {
    createPot({ mode: 'secret-santa' });
    await openPage();
    await pickName('Anna');
    await click(drawButton());
  });

  it('asks to draw again and shows only the new partner', async () => {
    const old = serverDraws()[0].label;
    resetPot();
    await openPage();

    expect(page()).toContain(RESET_NOTICE);
    expect(page()).not.toContain('drawpot.participant.santaDone');
    expect(page()).not.toContain('drawpot.participant.youAre');
    expect(listed()).toEqual([]);

    await pickName('Anna');
    await click(drawButton());
    const partner = serverDraws()[0].label;
    expect(partner).not.toBe(old);

    await openPage();
    expect(listed()).toEqual([partner]);
    expect(page()).toContain('drawpot.participant.santaDone');
    expect(page()).not.toContain(RESET_NOTICE);
  });

  it('keeps saying so until the new draw', async () => {
    resetPot();
    await openPage();
    await openPage();
    expect(page()).toContain(RESET_NOTICE);
  });

  it('notices the reset when an open page comes back to the foreground', async () => {
    resetPot();
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(page()).toContain(RESET_NOTICE);
    expect(page()).not.toContain('drawpot.participant.yourPartner');
    expect(drawButton()).toBeDefined();
  });

  it('shows the saved partner offline and when the pot is gone', async () => {
    const partner = serverDraws()[0].label;
    online = false;
    await openPage();
    expect(listed()).toEqual([partner]);

    online = true;
    now = state.expiresAt;
    await openPage();
    expect(page()).toContain('drawpot.errors.not_found');
    expect(listed()).toEqual([partner]);
  });
});

it('a view answered from before the draw does not count as a reset', async () => {
  createPot({ mode: 'secret-santa' });
  await openPage();
  await pickName('Anna');
  heldViews = [];
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await click(drawButton());
  await act(async () => heldViews?.forEach((release) => release()));

  expect(page()).not.toContain(RESET_NOTICE);
  expect(findHistory('abc123', undefined)?.draws).toEqual(serverDraws());
});

it('a view that arrives after the page was left does not count as a reset', async () => {
  createPot({ mode: 'secret-santa' });
  heldViews = [];
  await openPage();
  const late = heldViews;
  heldViews = null;
  await openPage();
  await pickName('Anna');
  await click(drawButton());
  await act(async () => late.forEach((release) => release()));

  expect(findHistory('abc123', undefined)?.draws).toEqual(serverDraws());
});

it('shows the pot from the first answer while a second load is still running', async () => {
  createPot({ mode: 'secret-santa' });
  heldViews = [];
  await openPage();
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(heldViews).toHaveLength(2);
  await act(async () => heldViews?.[0]());

  expect(drawButton()).toBeDefined();
});

describe('normal pot after a reset', () => {
  it('lists only draws of the current round', async () => {
    createPot({ mode: 'pot', maxDrawsPerParticipant: 2 });
    await openPage();
    await click(drawButton());
    await click(drawButton());
    await openPage();
    expect(listed()).toHaveLength(2);

    resetPot();
    await openPage();
    expect(page()).toContain(RESET_NOTICE);
    expect(listed()).toEqual([]);

    await click(drawButton());
    await openPage();
    expect(listed()).toEqual([serverDraws()[0].label]);
    expect(page()).not.toContain(RESET_NOTICE);
  });
});

// @vitest-environment happy-dom
/**
 * A draw whose answer gets lost on the way (#1761). The real page runs on the real pot rules
 * (`applyOp`); only `fetch` is replaced.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  applyOp,
  createState,
  validateCreateInput,
} from '../../../server/src/plugins/drawpot/core/logic';
import type { DrawPotState } from '../../../server/src/plugins/drawpot/core/types';
import { LayoutProvider } from '../../context/LayoutContext';
import { SILENCE_LIMIT_MS } from '../../lib/companion/companionRequest';
import { silentServer } from '../../lib/companion/testing/silentServer';
import { storage } from '../../lib/storage';
import { DrawPotParticipant } from './DrawPotParticipant';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

let state: DrawPotState;
let now: number;
/** What happens to the next draws: the answer is lost or never comes, or the request already is lost. */
let lost: ('answer' | 'request' | 'silence')[];
let viewsFail: boolean;
let root: Root | null = null;

const fakeFetch = async (url: string, init: RequestInit = {}) => {
  const isDraw = init.method === 'POST';
  const loss = isDraw ? lost.shift() : undefined;
  if (loss === 'request' || (!isDraw && viewsFail)) throw new TypeError('offline');
  const participantId = new URL(url, 'http://x').searchParams.get('participant') ?? '';
  const op = isDraw
    ? { op: 'draw' as const, ...JSON.parse(String(init.body)) }
    : { op: 'view' as const, participantId };
  const res = applyOp(state, op, ++now, () => 0);
  if (res.next) state = res.next;
  if (loss === 'silence') return silentServer()(url, init);
  if (loss === 'answer') throw new TypeError('connection lost');
  return { ok: res.status < 400, status: res.status, json: async () => res.body } as Response;
};

const page = () => document.body.textContent ?? '';
const listed = () => document.querySelectorAll('li .MuiListItemText-primary').length;
const tapDraw = () =>
  act(async () => {
    const button = [...document.querySelectorAll('button')].find((b) =>
      /^drawpot\.participant\.draw(Again)?$/.test(b.textContent ?? ''),
    );
    if (!button) throw new Error('no draw button');
    button.click();
  });

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fakeFetch);
  storage.clear();
  now = 1000;
  lost = [];
  viewsFail = false;
  const input = validateCreateInput({
    title: 'Raffle',
    entries: ['A', 'B', 'C', 'D'],
    settings: { mode: 'pot', removeDrawn: true, maxDrawsPerParticipant: null },
  });
  if (typeof input === 'string') throw new Error(input);
  state = createState('abc123', input, 'hash', now, () => 0);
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
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

it('shows a draw that arrived although its answer was lost; the next tap draws again', async () => {
  lost = ['answer'];
  await tapDraw();
  expect(state.draws).toHaveLength(1);
  expect(listed()).toBe(1);
  expect(page()).not.toContain('drawpot.errors.network');

  await tapDraw();
  expect(state.draws).toHaveLength(2);
});

it('asks for the same draw again while the pot cannot be reloaded', async () => {
  lost = ['answer'];
  viewsFail = true;
  await tapDraw();
  expect(page()).toContain('drawpot.errors.network');

  await tapDraw();
  expect(state.draws).toHaveLength(1);
  await tapDraw();
  expect(state.draws).toHaveLength(2);
});

it('draws once when the first request never arrived', async () => {
  lost = ['request'];
  await tapDraw();
  expect(state.draws).toHaveLength(0);
  expect(page()).toContain('drawpot.errors.network');

  await tapDraw();
  expect(state.draws).toHaveLength(1);
});

it('gives up on a server that does not answer, and shows the draw it made (#2267)', async () => {
  vi.useFakeTimers();
  lost = ['silence'];
  await tapDraw();
  expect(listed()).toBe(0);
  await act(() => vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS + 1000));
  expect(state.draws).toHaveLength(1);
  expect(listed()).toBe(1);
  vi.useRealTimers();
});

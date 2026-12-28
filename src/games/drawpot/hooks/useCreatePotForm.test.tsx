// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { silentServer } from '../../../lib/companion/testing/silentServer';
import { drawPotApi } from '../logic/api';
import { clearPotDraft, EMPTY_POT_FIELDS, loadPotDraft } from '../logic/createDraft';
import { useCreatePotForm, type CreatePotForm } from './useCreatePotForm';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));

const DRAFT_KEY = 'drawpot_draft';
let root: Root;
let form: CreatePotForm;
function Form() {
  const current = useCreatePotForm();
  useEffect(() => {
    form = current;
  });
  return null;
}
function open() {
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Form />));
}
function leaveAndReturn() {
  act(() => root.unmount());
  open();
}
function fill() {
  act(() => {
    form.setTitle('Secret santa');
    form.setDescription('Up to 10 euros');
    form.setEntriesText('Anna\nBen');
    form.setMode('secret-santa');
    form.setMaxDraws(null);
  });
}

beforeEach(() => {
  localStorage.clear();
  clearPotDraft();
  open();
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

describe('the form of a new draw pot (#2199)', () => {
  it('is still filled in after leaving the page', () => {
    fill();
    leaveAndReturn();
    expect(form).toMatchObject({
      title: 'Secret santa',
      description: 'Up to 10 euros',
      entriesText: 'Anna\nBen',
      mode: 'secret-santa',
      maxDraws: null,
    });
    act(() => form.appendEntries('Cleo'));
    leaveAndReturn();
    expect(form.entriesText).toBe('Anna\nBen\nCleo');
  });

  it('starts fresh once the pot is created, not when that failed', async () => {
    const create = vi.spyOn(drawPotApi, 'create').mockRejectedValueOnce(new Error('offline'));
    fill();
    await act(() => form.submit());
    leaveAndReturn();
    expect(form.title).toBe('Secret santa');

    create.mockResolvedValueOnce({ id: 'pot', adminKey: 'key', expiresAt: 1 });
    await act(() => form.submit());
    expect(navigate).toHaveBeenCalled();
    leaveAndReturn();
    expect(form).toMatchObject({ title: '', entriesText: '', mode: 'pot' });
  });

  it('gives up on a server that does not answer (#2267)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', silentServer());
    fill();
    await act(async () => void form.submit());
    expect(form).toMatchObject({ submitting: true, submitError: null });
    await act(() => vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS + 1000));
    expect(form).toMatchObject({ submitting: false, submitError: 'network' });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps nothing when nothing is typed', () => {
    fill();
    act(() => {
      form.setTitle('');
      form.setDescription('');
      form.setEntriesText(' ');
    });
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('offers no server that is not connected any more', () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: 'Pot', target: 'companion' }));
    leaveAndReturn();
    expect([form.title, form.target]).toEqual(['Pot', 'cloud']);
  });

  it('replaces fields it does not understand with their default', () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: 7, mode: 'x', maxDraws: -1 }));
    expect(loadPotDraft()).toEqual(EMPTY_POT_FIELDS);
  });
});

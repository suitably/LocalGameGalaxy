// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasStorageWriteFailed } from '../../../../lib/storageWriteFailure';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { saveTabletopSession } from '../../logic/tabletopStorage';
import type { TabletopGameDefinition } from '../../logic/types';
import { useTabletopAutosave } from '../useTabletopAutosave';

vi.mock('../../logic/tabletopStorage', () => ({
  saveTabletopSession: vi.fn(() => Promise.resolve()),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(saveTabletopSession).mockClear();
});
afterEach(() => vi.useRealTimers());

function Table({ game }: { game: TabletopGameDefinition }) {
  useTabletopAutosave('local:B', 'B', game, true);
  return null;
}

it('saves a table only under the key of its own game (#1300)', () => {
  const [a, b] = ['A', 'B'].map((id) => validateAndSanitizeGame({ id, name: id }));
  const root = createRoot(document.createElement('div'));
  for (const game of [a, b]) {
    act(() => root.render(<Table game={game} />));
    act(() => void vi.advanceTimersByTime(1000));
  }
  expect(vi.mocked(saveTabletopSession).mock.calls).toEqual([['local:B', b]]);
  act(() => root.unmount());
});

describe('a change that still waits for the delay (#1772)', () => {
  const table = (id: string, name = id) => validateAndSanitizeGame({ id, name });
  const saved = () => vi.mocked(saveTabletopSession).mock.calls;
  let root: Root;
  const show = (id: string, game: TabletopGameDefinition, enabled = true) =>
    act(() => root.render(<Page id={id} game={game} enabled={enabled} />));

  function Page({
    id,
    game,
    enabled,
  }: {
    id: string;
    game: TabletopGameDefinition;
    enabled: boolean;
  }) {
    useTabletopAutosave(`local:${id}`, id, game, enabled);
    return null;
  }
  beforeEach(() => {
    root = createRoot(document.createElement('div'));
  });

  it('is written when the table is left, once', () => {
    const newest = table('A', 'moved');
    show('A', table('A'));
    show('A', newest);
    expect(saved()).toEqual([]);
    act(() => root.unmount());
    act(() => void vi.advanceTimersByTime(5000));
    expect(saved()).toEqual([['local:A', newest]]);
  });

  it('is written when the page is hidden or closed, once', () => {
    const [first, second] = [table('A', 'first'), table('A', 'second')];
    show('A', first);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    visibility.mockRestore();
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(saved()).toEqual([['local:A', first]]);
    show('A', second);
    act(() => void window.dispatchEvent(new Event('pagehide')));
    act(() => root.unmount());
    expect(saved()).toEqual([
      ['local:A', first],
      ['local:A', second],
    ]);
  });

  it('is written under its own key when another game opens', () => {
    const a = table('A');
    show('A', a);
    show('B', a, false); // B is still loading
    expect(saved()).toEqual([['local:A', a]]);
    act(() => root.unmount());
    expect(saved()).toHaveLength(1);
  });

  it('is dropped when the table starts again', () => {
    show('A', table('A'));
    show('A', table('A'), false);
    act(() => root.unmount());
    expect(saved()).toEqual([]);
  });

  it('is not written again after the delay has saved it', () => {
    show('A', table('A'));
    act(() => void vi.advanceTimersByTime(1000));
    act(() => root.unmount());
    expect(saved()).toHaveLength(1);
  });
});

it('brings up the storage warning when the table cannot be stored (#2264)', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const full = new DOMException('full', 'QuotaExceededError');
  vi.mocked(saveTabletopSession).mockRejectedValueOnce(full);
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Table game={validateAndSanitizeGame({ id: 'B', name: 'B' })} />));
  expect(hasStorageWriteFailed()).toBe(false);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(hasStorageWriteFailed()).toBe(true);
  act(() => root.unmount());
  warn.mockRestore();
});

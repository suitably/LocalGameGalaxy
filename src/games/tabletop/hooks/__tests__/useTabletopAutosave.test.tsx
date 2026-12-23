// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { saveTabletopSession } from '../../logic/tabletopStorage';
import type { TabletopGameDefinition } from '../../logic/types';
import { useTabletopAutosave } from '../useTabletopAutosave';

vi.mock('../../logic/tabletopStorage', () => ({
  saveTabletopSession: vi.fn(() => Promise.resolve()),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

beforeEach(() => vi.useFakeTimers());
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

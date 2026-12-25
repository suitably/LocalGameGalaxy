// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useImposterSetupState } from './useImposterSetupState';

vi.mock('../logic/imposterRepository', () => ({
  getImposterCategories: () => Promise.resolve([{ id: 'general', name: { en: 'G', de: 'A' } }]),
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
});

describe('useImposterSetupState', () => {
  it('shows the imposter count it starts the round with', async () => {
    const onStart = vi.fn();
    let setup!: ReturnType<typeof useImposterSetupState>;
    const Probe = ({ players }: { players: number }) => {
      setup = useImposterSetupState(players, onStart);
      return null;
    };
    const root = createRoot(document.createElement('div'));
    for (const [players, expected] of [
      [8, 2],
      [12, 3],
    ]) {
      await act(async () => root.render(<Probe players={players} />));
      expect(setup.settings.imposterCount).toBe(expected);
      act(() => setup.start());
      expect(onStart).toHaveBeenLastCalledWith(
        expect.objectContaining({ imposterCount: expected }),
      );
    }
    act(() => root.unmount());
  });
});

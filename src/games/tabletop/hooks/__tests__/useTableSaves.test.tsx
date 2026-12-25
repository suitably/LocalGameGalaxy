// @vitest-environment happy-dom
/** #1300: a save nobody waits for any more must not replace the running table. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { CompanionRequestError } from '../../../../lib/companion/companionRequest';
import { loadServerSave, saveStateOnServer } from '../../logic/tabletopServerApi';
import type { TabletopGameDefinition } from '../../logic/types';
import { useTableSaves, type TableSaves } from '../useTableSaves';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name?: string }) => `${key} ${values?.name ?? ''}`.trim(),
  }),
}));
vi.mock('../../logic/tabletopServerApi', () => ({
  loadServerSave: vi.fn(),
  saveStateOnServer: vi.fn(),
  listServerSaves: () => Promise.resolve({ saves: [] }),
}));
vi.mock('../../logic/tabletopStorage', () => ({
  listNamedSaves: () => Promise.resolve([]),
  getLocalTemplate: () => Promise.resolve(null),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const running = validateAndSanitizeGame({ id: 'g', name: 'Running' });
const saved = validateAndSanitizeGame({ id: 'g', name: 'Saved' });
const onLoad = vi.fn<(game: TabletopGameDefinition) => void>();

let saves: TableSaves;
let root: Root;
let answer: (game: TabletopGameDefinition) => void;
let fail: (error: Error) => void;
function Host({ open }: { open: boolean }) {
  const result = useTableSaves(running, 'server', onLoad, open);
  useEffect(() => {
    saves = result;
  });
  return null;
}
const dialog = (open: boolean) => act(async () => root.render(<Host open={open} />));
let done: boolean | undefined;
const startLoading = () => {
  done = undefined;
  act(() => void saves.load('server', 's1').then((ok) => (done = ok)));
};

describe('loading a named save', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(loadServerSave).mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          answer = resolve;
          fail = reject;
        }),
    );
    root = createRoot(document.createElement('div'));
    await dialog(true);
  });
  afterEach(() => act(() => root.unmount()));

  it('shows the save as loading, then puts it on the table', async () => {
    startLoading();
    expect(saves).toMatchObject({ busy: true, loadingId: 's1' });
    await act(async () => answer(saved));
    expect(onLoad).toHaveBeenCalledExactlyOnceWith(saved);
    expect(done).toBe(true);
    expect(saves).toMatchObject({ busy: false, loadingId: null });
  });

  it('drops a save that arrives after the dialog was closed', async () => {
    startLoading();
    await dialog(false);
    // opening it again must not wait for the save that was given up
    await dialog(true);
    expect(saves).toMatchObject({ busy: false, loadingId: null });

    await act(async () => answer(saved));
    expect(onLoad).not.toHaveBeenCalled();
    expect(done).toBe(false);
  });

  it('drops a save that arrives after the table was left', async () => {
    startLoading();
    act(() => root.unmount());
    await act(async () => answer(saved));
    expect(onLoad).not.toHaveBeenCalled();
  });

  it('reports a failed load only while the dialog waits for it', async () => {
    startLoading();
    await act(async () => fail(new Error('offline')));
    expect(saves).toMatchObject({ busy: false, error: 'offline' });

    startLoading();
    await dialog(false);
    await act(async () => fail(new Error('late')));
    expect(saves.error).toBeNull();
  });

  it("says a name clash in the app language, with the server's free name", async () => {
    vi.mocked(saveStateOnServer).mockRejectedValue(
      new CompanionRequestError(409, 'A save with this name already exists', undefined, undefined, {
        suggestion: 'Game (2)',
      }),
    );
    await act(async () => void (await saves.save('server', 'Game')));
    expect(saves.error).toBe('games.tabletop.saves.nameTakenSuggestion Game (2)');
  });
});

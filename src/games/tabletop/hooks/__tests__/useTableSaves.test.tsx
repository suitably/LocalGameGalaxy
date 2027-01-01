// @vitest-environment happy-dom
/** #1300: a save nobody waits for any more must not replace the running table. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { CompanionRequestError } from '../../../../lib/companion/companionRequest';
import { listServerSaves, loadServerSave, saveStateOnServer } from '../../logic/tabletopServerApi';
import { listNamedSaves } from '../../logic/tabletopStorage';
import type { TabletopGameDefinition } from '../../logic/types';
import { companionConnection } from '../../../../lib/companion/companionSettings';
import { useTableSaves, type TableSaves } from '../useTableSaves';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name?: string }) => `${key} ${values?.name ?? ''}`.trim(),
  }),
}));
vi.mock('../../logic/tabletopServerApi', () => ({
  loadServerSave: vi.fn(),
  saveStateOnServer: vi.fn(),
  listServerSaves: vi.fn(),
}));
vi.mock('../../logic/tabletopStorage', () => ({
  listNamedSaves: vi.fn(),
  getLocalTemplate: () => Promise.resolve(null),
}));
vi.mock('../../../../lib/companion/companionSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  companionConnection: vi.fn(),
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
    vi.mocked(companionConnection).mockReturnValue(null);
    vi.mocked(listNamedSaves).mockResolvedValue([]);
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

describe('a companion server that refuses or does not answer (#2144)', () => {
  const show = async () => {
    root = createRoot(document.createElement('div'));
    await dialog(true);
  };
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(companionConnection).mockReturnValue({ url: 'http://server', token: 'token' });
    vi.mocked(listNamedSaves).mockResolvedValue([]);
  });
  afterEach(() => act(() => root.unmount()));

  it.each([
    [new CompanionRequestError(403, 'Missing scope'), 'server.error.denied (Missing scope)'],
    [new TypeError('Failed to fetch'), 'server.error.offline'],
  ])('says why its saves are missing: %s', async (failure, text) => {
    vi.mocked(listServerSaves).mockRejectedValue(failure);
    await show();
    expect(saves).toMatchObject({ serverError: text, error: null });
  });

  it('says why a save was not stored', async () => {
    vi.mocked(listServerSaves).mockResolvedValue({
      saves: [],
      permissions: { saveStates: true, saveTemplates: false },
    });
    vi.mocked(saveStateOnServer).mockRejectedValue(new CompanionRequestError(500, 'disk full'));
    await show();
    await act(async () => void (await saves.save('server', 'Game')));
    expect(saves).toMatchObject({ serverError: null, error: 'server.error.failed (disk full)' });
  });

  it("keeps the message of this device's storage", async () => {
    vi.mocked(listServerSaves).mockResolvedValue({
      saves: [],
      permissions: { saveStates: true, saveTemplates: false },
    });
    vi.mocked(listNamedSaves).mockRejectedValue(new Error('blocked'));
    await show();
    expect(saves).toMatchObject({ serverError: null, error: 'blocked' });
  });
});

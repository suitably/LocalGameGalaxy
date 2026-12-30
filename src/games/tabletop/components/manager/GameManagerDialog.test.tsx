// @vitest-environment happy-dom
/** #1300: a game picked in the manager opens only while it is still wanted. */
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditGameDialog } from './EditGameDialog';
import type { GameCardItem } from './GameCardItem';
import { deleteTabletopGame, getTabletopGame, saveTabletopGame } from '../../logic/tabletopStorage';
import { TabletopError } from '../../logic/tabletopErrors';
import type { TabletopGameDefinition } from '../../logic/types';
import { GameManagerDialog } from './GameManagerDialog';

type EditorProps = ComponentProps<typeof EditGameDialog>;
type CardProps = ComponentProps<typeof GameCardItem>;
const stubs = vi.hoisted(() => ({
  cards: {} as Record<string, unknown>,
  editing: null as string | null,
  editor: null as unknown,
  answers: {} as Record<string, (game: unknown) => void>,
  failFolder: (_: unknown) => {},
  local: [] as unknown[],
}));

vi.mock('react-i18next', () => {
  const t = (key: string, options?: { error?: string }) =>
    options?.error ? `${key}|${options.error}` : key;
  return { useTranslation: () => ({ t }) };
});
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
vi.mock('../../hooks/useTabletopGames', () => {
  const summary = (id: string) => ({ id, name: id, supportedModes: ['solo'] });
  const server = {
    games: [summary('A'), summary('B')],
    loading: false,
    error: null,
    serverConnected: true,
    supportsLocalFolder: true,
    refreshing: false,
    refresh: () => Promise.resolve(),
    reload: () => Promise.resolve(),
    loadGameFromServer: (id: string) =>
      new Promise((resolve) => {
        stubs.answers[id] = resolve;
      }),
    pickLocalFolder: () =>
      new Promise((resolve, reject) => {
        stubs.answers.folder = resolve;
        stubs.failFolder = reject;
      }),
  };
  return { useTabletopGames: () => server };
});
vi.mock('../../logic/tabletopStorage', () => ({
  listTabletopGames: () => Promise.resolve(stubs.local),
  getTabletopGame: vi.fn(() => Promise.resolve(null)),
  saveTabletopGame: vi.fn(() => Promise.resolve()),
  deleteTabletopGame: vi.fn(),
}));
vi.mock('./GameCardItem', () => ({
  GameCardItem: (props: CardProps) => {
    stubs.cards[props.game.id] = props;
    return null;
  },
}));
vi.mock('./EditGameDialog', () => ({
  EditGameDialog: (props: EditorProps) => {
    stubs.editing = props.game?.id ?? null;
    stubs.editor = props;
    return null;
  },
}));
vi.mock('./ImportWorkshopDialog', () => ({ ImportWorkshopDialog: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const card = (id: string) => stubs.cards[id] as CardProps;
const editor = () => stubs.editor as EditorProps;
const onPlayLocal = vi.fn();
const onPlayParty = vi.fn();
const onClose = vi.fn();
let root: Root;
const show = (open: boolean) =>
  act(async () =>
    root.render(<GameManagerDialog {...{ open, onClose, onPlayLocal, onPlayParty }} />),
  );
const click = (action: 'onPlayLocal' | 'onPlayParty' | 'onEdit', id: string) =>
  act(async () => {
    card(id)[action](id);
  });
const arrive = (id: string) =>
  act(async () => stubs.answers[id]({ id, name: id } as TabletopGameDefinition));

const pickFolder = () =>
  act(async () => {
    const buttons = [...document.querySelectorAll('button')];
    buttons.find((b) => b.textContent === 'games.tabletop.open_local_folder')!.click();
  });
const alertText = () => document.querySelector('[role=alert]')?.textContent;

describe('a game of the server picked in the game manager (#1300)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    root = createRoot(document.createElement('div'));
    await show(true);
  });
  afterEach(() => act(() => root.unmount()));

  it('is shown as loading and opens when it arrives', async () => {
    await click('onPlayLocal', 'A');
    expect([card('A').opening, card('B').opening]).toEqual(['play', undefined]);
    await arrive('A');
    expect(saveTabletopGame).toHaveBeenCalledOnce();
    expect(onPlayLocal).toHaveBeenCalledExactlyOnceWith('A');
    expect(onClose).toHaveBeenCalledOnce();
    expect(card('A').opening).toBeUndefined();
  });

  it('does not open or stay on the device after the dialog was closed', async () => {
    await click('onPlayParty', 'A');
    await show(false);
    await show(true);
    expect(card('A').opening).toBeUndefined();
    await arrive('A');
    expect(onPlayParty).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(saveTabletopGame).not.toHaveBeenCalled();
  });

  it('gives way to the game picked after it', async () => {
    await click('onPlayLocal', 'A');
    await click('onPlayLocal', 'B');
    await arrive('A');
    expect(onPlayLocal).not.toHaveBeenCalled();
    expect([card('A').opening, card('B').opening]).toEqual([undefined, 'play']);
    await arrive('B');
    expect(onPlayLocal).toHaveBeenCalledExactlyOnceWith('B');
  });

  it('opens the editor only while the dialog is open', async () => {
    await click('onEdit', 'A');
    expect(card('A').opening).toBe('edit');
    await show(false);
    await arrive('A');
    expect(stubs.editing).toBeNull();

    await show(true);
    await click('onEdit', 'A');
    await arrive('A');
    expect(stubs.editing).toBe('A');
  });

  it('stores and opens a folder only while the dialog is open', async () => {
    await pickFolder();
    await show(false);
    await arrive('folder');
    expect(saveTabletopGame).not.toHaveBeenCalled();
    expect(onPlayLocal).not.toHaveBeenCalled();

    await show(true);
    await pickFolder();
    await arrive('folder');
    expect(saveTabletopGame).toHaveBeenCalledOnce();
    expect(onPlayLocal).toHaveBeenCalledExactlyOnceWith('folder');
  });
});

describe('what goes wrong in the game manager is said (#1768)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    stubs.local = [];
    act(() => root.unmount());
  });

  it('names why a folder was not opened, but not when the picker was cancelled', async () => {
    await show(true);
    await pickFolder();
    await act(async () => stubs.failFolder(new DOMException('cancelled', 'AbortError')));
    expect(alertText()).toBeUndefined();

    await pickFolder();
    await act(async () => stubs.failFolder(new TabletopError('folder_no_json')));
    expect(alertText()).toBe(
      'games.tabletop.folder_import_failed|games.tabletop.errors.folder_no_json',
    );
    expect(onPlayLocal).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('reports a folder game that could not be stored', async () => {
    vi.mocked(saveTabletopGame).mockRejectedValueOnce(new Error('QuotaExceeded'));
    await show(true);
    await pickFolder();
    await arrive('folder');
    expect(alertText()).toBe('games.tabletop.folder_import_failed|QuotaExceeded');
    expect(onPlayLocal).not.toHaveBeenCalled();
  });

  it('reports a game of this device that could not be deleted', async () => {
    stubs.local = [{ id: 'mine', name: 'mine', supportedModes: ['solo'] }];
    vi.mocked(deleteTabletopGame).mockRejectedValueOnce(new Error('blocked'));
    await show(true);
    await act(async () => card('mine').onDelete('mine'));
    expect(alertText()).toBe('games.tabletop.delete_failed|blocked');
  });

  it('keeps the editor open with the reason until the game is stored (#2264)', async () => {
    const mine = { id: 'mine', name: 'mine', supportedModes: ['solo'] };
    stubs.local = [mine];
    vi.mocked(getTabletopGame).mockResolvedValueOnce(mine as unknown as TabletopGameDefinition);
    vi.mocked(saveTabletopGame).mockRejectedValueOnce(new Error('QuotaExceeded'));
    await show(true);
    await click('onEdit', 'mine');
    const save = () => act(() => editor().onSave({ ...editor().game!, name: 'edited' }));
    await save();
    expect(stubs.editing).toBe('mine');
    expect(editor().error).toBe('games.tabletop.device_save_failed|QuotaExceeded');
    expect(alertText()).toBeUndefined();

    await save();
    expect(stubs.editing).toBeNull();
    expect(vi.mocked(saveTabletopGame).mock.lastCall![0].name).toBe('edited');
    expect(alertText()).toBeUndefined();
  });

  it('keeps what another game reports out of the editor and shows it afterwards (#2264)', async () => {
    const game = (id: string) => ({ id, name: id, supportedModes: ['solo'] });
    stubs.local = [game('gone'), game('mine')];
    let failDelete = (_: Error) => {};
    vi.mocked(deleteTabletopGame).mockReturnValueOnce(
      new Promise((_, reject) => {
        failDelete = reject;
      }),
    );
    vi.mocked(getTabletopGame).mockResolvedValueOnce(
      game('mine') as unknown as TabletopGameDefinition,
    );
    await show(true);
    await act(async () => card('gone').onDelete('gone'));
    await click('onEdit', 'mine');
    await act(async () => failDelete(new Error('blocked')));
    expect(stubs.editing).toBe('mine');
    expect(editor().error).toBeNull();

    await act(async () => editor().onClose());
    expect(alertText()).toBe('games.tabletop.delete_failed|blocked');
  });
});

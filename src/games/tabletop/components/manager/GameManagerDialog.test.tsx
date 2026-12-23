// @vitest-environment happy-dom
/** #1300: a game picked in the manager opens only while it is still wanted. */
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameCardItem } from './GameCardItem';
import { saveTabletopGame } from '../../logic/tabletopStorage';
import type { TabletopGameDefinition } from '../../logic/types';
import { GameManagerDialog } from './GameManagerDialog';

type CardProps = ComponentProps<typeof GameCardItem>;
const stubs = vi.hoisted(() => ({
  cards: {} as Record<string, unknown>,
  editing: null as string | null,
  answers: {} as Record<string, (game: unknown) => void>,
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
vi.mock('../../hooks/useTabletopGames', () => {
  const summary = (id: string) => ({ id, name: id, supportedModes: ['solo'] });
  const server = {
    games: [summary('A'), summary('B')],
    loading: false,
    error: null,
    serverConnected: true,
    supportsLocalFolder: true,
    refresh: () => Promise.resolve(),
    loadGameFromServer: (id: string) =>
      new Promise((resolve) => {
        stubs.answers[id] = resolve;
      }),
    pickLocalFolder: () =>
      new Promise((resolve) => {
        stubs.answers.folder = resolve;
      }),
  };
  return { useTabletopGames: () => server };
});
vi.mock('../../logic/tabletopStorage', () => ({
  listTabletopGames: () => Promise.resolve([]),
  getTabletopGame: () => Promise.resolve(null),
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
  EditGameDialog: ({ game }: { game: { id: string } | null }) => {
    stubs.editing = game?.id ?? null;
    return null;
  },
}));
vi.mock('./ImportWorkshopDialog', () => ({ ImportWorkshopDialog: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const card = (id: string) => stubs.cards[id] as CardProps;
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
    const pickFolder = () =>
      act(async () => {
        const buttons = [...document.querySelectorAll('button')];
        buttons.find((b) => b.textContent === 'games.tabletop.open_local_folder')!.click();
      });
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

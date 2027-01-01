// @vitest-environment happy-dom
/** Entering and changing names in the player list and in a running game (#1288). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { LocalPlayersDialog } from '../pass-and-play';
import { PlayerManagerCard } from './PlayerManagerCard';
import type { LobbyPlayerItem } from './types';
import { useLobbyPlayers } from './useLobbyPlayers';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const DEFAULTS = ['Player 1', 'Player 2', 'Player 3'];
function Setup() {
  const lobby = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.IMPOSTER_SETUP_PLAYERS,
    defaultPlayers: DEFAULTS,
    minPlayers: 3,
  });
  return (
    <PlayerManagerCard
      players={lobby.players}
      onAddPlayer={lobby.addPlayer}
      onRemovePlayer={lobby.removePlayer}
      onRenamePlayer={lobby.renamePlayer}
    />
  );
}

let root: Root;
const chips = () =>
  [...document.querySelectorAll('.MuiChip-label')].map((chip) => chip.textContent);
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;
const click = (el: Element) =>
  act(async () => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const add = async (name: string) => {
  await type(document.querySelector<HTMLInputElement>('input')!, name);
  await click(button('common.add'));
};
const rename = async (index: number, name: string) => {
  await click(document.querySelectorAll('.MuiChip-root')[index]);
  await type([...document.querySelectorAll('input')].at(-1)!, name);
  await act(async () => [...document.querySelectorAll('form')].at(-1)!.requestSubmit());
};

beforeEach(() => {
  storage.remove(STORAGE_KEYS.LOCAL_ROSTER);
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

describe('PlayerManagerCard', () => {
  beforeEach(() => act(async () => root.render(<Setup />)));

  it('three names in a fresh setup are exactly three players', async () => {
    expect(chips()).toEqual(DEFAULTS);
    for (const name of ['Anna', 'Ben', 'Cleo']) await add(name);
    expect(chips()).toEqual(['Anna', 'Ben', 'Cleo']);
  });

  it('a tap on a name changes it, a taken name is refused', async () => {
    await rename(1, 'Ben');
    expect(chips()).toEqual(['Player 1', 'Ben', 'Player 3']);
    await rename(0, 'ben');
    expect(chips()).toEqual(['Player 1', 'Ben', 'Player 3']);
    expect(document.body.textContent).toContain('lobby.duplicatePlayer');
  });
});

describe('PlayerManagerCard with players of a running game', () => {
  it('one of two saved players with the same name gets another one', async () => {
    const card = (players: LobbyPlayerItem[]) => (
      <PlayerManagerCard
        players={players}
        onAddPlayer={() => true}
        onRemovePlayer={() => {}}
        onRenamePlayer={() => {}}
      />
    );
    const saved = ['Player 2', 'Player 2'].map((name, i) => ({ name, id: String(i) }));
    await act(async () => root.render(card(saved)));
    await act(async () => root.render(card([{ ...saved[0], name: 'Anna' }, saved[1]])));
    expect(chips()).toEqual(['Anna', 'Player 2']);
  });
});

describe('LocalPlayersDialog', () => {
  const onApply = vi.fn();
  const onRename = vi.fn();
  beforeEach(async () => {
    vi.clearAllMocks();
    const names = ['Player 1', 'Player 2'];
    const props = { open: true, names, onApply, onRename, onClose: () => {} };
    await act(async () => root.render(<LocalPlayersDialog {...props} />));
  });

  it('new names alone keep the game', async () => {
    await add('Anna');
    await rename(1, 'Ben');
    await click(button('common.save'));
    expect(onRename).toHaveBeenCalledWith(['Anna', 'Ben']);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('another player starts over, also one who takes the place of a removed one', async () => {
    await click(document.querySelectorAll('.MuiChip-deleteIcon')[1]);
    await add('Anna');
    await add('Ben');
    await click(button('common.passAndPlay.playersApply'));
    expect(onApply).toHaveBeenCalledWith(['Anna', 'Ben'], ['Player 1', undefined]);
    expect(onRename).not.toHaveBeenCalled();
  });
});

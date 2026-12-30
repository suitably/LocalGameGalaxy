// @vitest-environment happy-dom
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MenuItem } from '../../context/headerLayoutContextCore';
import { piecePalette } from '../../lib/themeTokens';
import { CardsGame } from './CardsGame';

const header = vi.hoisted(() => ({
  items: [] as unknown[],
  setMenuItems: (items: unknown[]) => void (header.items = items),
  setHomeAction: vi.fn(),
}));
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('react-i18next', async (original) => {
  const t = (key: string) => key;
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t, i18n: { language: 'en' } }),
  };
});

let root: Root;
const open = () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <ThemeProvider theme={createTheme({ palette: { piece: piecePalette } })}>
        <CardsGame />
      </ThemeProvider>,
    ),
  );
};
/** Leaving the page and a reload look the same to the game: it is mounted afresh. */
const reopen = () => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  open();
};
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
const press = (text: string) => act(() => button(text)!.click());
const menu = (label: string) =>
  act(() => void (header.items as MenuItem[]).find((i) => i.label === label)!.action());
const text = () => document.body.textContent;
const type = (index: number, value: string) =>
  act(() => {
    const input = document.querySelectorAll<HTMLInputElement>('input[type=number]')[index];
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const start = (title: string) => {
  press(title);
  press('games.cards.start_session');
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  open();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('CardsGame after a reload or the way back to the hub', () => {
  it('keeps the lives, the marked loser and the undo of Schwimmen', () => {
    start('games.cards.schwimmen.title');
    press('games.cards.schwimmen.lose_life_btn');
    press('games.cards.schwimmen.deduct_lives_btn');
    press('games.cards.schwimmen.lose_life_btn');
    const before = text();
    expect(before).toContain('games.cards.round 2');
    reopen();
    expect(text()).toBe(before);
    menu('games.cards.undo');
    expect(text()).toContain('games.cards.round 1');
  });

  it('keeps the points and the open bids of Oh Hell', () => {
    start('games.cards.ohell.title');
    type(0, '1');
    type(1, '1');
    type(2, '0');
    press('games.cards.continue_to_tricks');
    type(0, '1');
    press('games.cards.complete_round');
    type(1, '2');
    expect(text()).toContain('games.cards.current_score: 30P');
    reopen();
    expect(text()).toContain('games.cards.current_score: 30P');
    expect(text()).toContain('games.cards.round 2/19');
    expect(document.querySelectorAll('input')[1].value).toBe('2');
  });

  it('keeps the points of the universal counter, and its undo', () => {
    start('games.cards.universal.title');
    press('+10');
    press('games.cards.complete_round');
    press('+5');
    const before = text();
    expect(before).toContain(': 10P');
    reopen();
    expect(text()).toBe(before);
    menu('games.cards.undo');
    expect(text()).not.toContain(': 10P');
  });

  it('ends the sheet only with "New game", after the question', () => {
    start('games.cards.ohell.title');
    expect(header.setHomeAction).not.toHaveBeenCalled();
    menu('games.cards.new_game');
    expect(text()).toContain('games.cards.restart_message');
    press('common.cancel');
    expect(text()).toContain('games.cards.round 1/19');
    menu('games.cards.new_game');
    press('games.cards.new_game');
    expect(button('games.cards.start_session')?.textContent).toContain('games.cards.ohell.title');
    reopen();
    expect(button('games.cards.start_session')).toBeDefined();
  });

  it('opens the setup when the stored sheet is unusable', () => {
    localStorage.setItem('cards_current_game', '{"gameId":"gone","players":["Ada"]}');
    reopen();
    expect(button('games.cards.start_session')).toBeDefined();
  });
});

it.each(['schwimmen', 'ohell', 'universal'])(
  'opens the rules while a %s sheet is running (#2361)',
  (game) => {
    start(`games.cards.${game}.title`);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    menu('common.how_to_play');
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('common.how_to_play');
  },
);

describe('CardsGame Oh Hell corrections', () => {
  it('books only matching tricks and takes a round back', () => {
    start('games.cards.ohell.title');
    type(0, '1');
    type(1, '1');
    expect(button('games.cards.continue_to_tricks')!.disabled).toBe(true);
    type(2, '0');
    press('games.cards.continue_to_tricks');
    menu('games.cards.undo');
    press('games.cards.continue_to_tricks');
    expect(button('games.cards.complete_round')!.disabled).toBe(true);
    type(0, '1');
    press('games.cards.complete_round');
    expect(text()).toContain('games.cards.round 2/19');
    menu('games.cards.undo');
    expect(text()).toContain('games.cards.round 1/19');
    expect(text()).not.toContain('games.cards.current_score: 30P');
    expect(document.querySelectorAll('input')[0].value).toBe('1');
  });
});

describe('CardsGame setup', () => {
  it('applies the player limit of the chosen game', () => {
    localStorage.setItem(
      'galaxy_local_roster',
      JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ name: `P${i}` }))),
    );
    reopen();
    expect(button('games.cards.start_session')!.disabled).toBe(false);
    press('games.cards.ohell.title');
    expect(button('games.cards.start_session')!.disabled).toBe(true);
    expect(text()).toContain('games.cards.too_many_players');
    press('games.cards.universal.title');
    expect(button('games.cards.start_session')!.disabled).toBe(false);
  });

  it('names the chosen game on the start button through its translation key', () => {
    press('games.cards.universal.title');
    expect(button('games.cards.start_session')!.textContent).toContain(
      '(games.cards.universal.title)',
    );
  });
});

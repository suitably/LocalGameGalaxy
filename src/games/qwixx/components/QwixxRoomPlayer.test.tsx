// @vitest-environment happy-dom
import { act, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { appTheme } from '../../../lib/theme';
import { createInitialSheet } from '../logic/qwixxReducer';
import { INITIAL_QWIXX_ROOM, qwixxRoomReducer } from '../logic/qwixxRoom';
import type { PlayerSheet } from '../logic/types';
import { QwixxRoomPlayer } from './QwixxRoomPlayer';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const ROOMS = { a: 'PHONE_A', b: 'PHONE_B' }; // own storage per phone
const sheetKey = (id: 'a' | 'b') => `${STORAGE_PREFIXES.QWIXX_ROOM_SHEET}${ROOMS[id]}_g1`;

const START = qwixxRoomReducer(INITIAL_QWIXX_ROOM, {
  type: 'START',
  hostId: 'a',
  gameId: 'g1',
  players: [
    { id: 'a', name: 'Anna' },
    { id: 'b', name: 'Ben' },
  ],
});

/** Two phones on one room state (no network). */
function TwoPhones() {
  const [state, dispatch] = useReducer(qwixxRoomReducer, START);
  const phones = ['a', 'b'] as const;
  return phones.map((id) => (
    <div key={id} id={id} data-over={state.isGameOver}>
      <QwixxRoomPlayer roomId={ROOMS[id]} myId={id} state={state} dispatch={dispatch} />
    </div>
  ));
}

describe('QwixxRoomPlayer', () => {
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    storage.remove(sheetKey('a'));
    storage.remove(sheetKey('b'));
    vi.unstubAllGlobals();
  });

  const saved = (id: 'a' | 'b') => storage.getJson<PlayerSheet | null>(sheetKey(id), null)!;
  const isOver = () => document.getElementById('a')!.dataset.over === 'true';
  const tapCell = (id: 'a' | 'b', cell: string) =>
    act(() =>
      document
        .querySelector<HTMLElement>(`#${id} [data-room-target="qwixx.cell.${cell}"]`)!
        .click(),
    );
  const reopenRow = (id: 'a' | 'b', index: number) =>
    act(() => {
      const label = 'common.a11y.unlock_row';
      const locks = document.querySelectorAll<HTMLElement>(`#${id} [aria-label="${label}"]`);
      locks[index].click();
    });

  it('a second row closed by mistake and reopened opens on the other phone, the game goes on', () => {
    const blue = { crossed: [12, 11, 10, 9, 8], isLocked: false };
    const red = { crossed: [2, 3, 4, 5, 6, 12], isLocked: true };
    storage.setJson(sheetKey('a'), { ...createInitialSheet('Anna'), blue });
    storage.setJson(sheetKey('b'), { ...createInitialSheet('Ben'), red });
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <TwoPhones />
        </ThemeProvider>,
      ),
    );
    expect(isOver()).toBe(false);
    expect(saved('a').red.isLocked).toBe(true);

    tapCell('a', 'blue.2');
    expect(isOver()).toBe(true);
    expect(saved('b').blue.isLocked).toBe(true);

    reopenRow('a', 1);
    expect(isOver()).toBe(false);
    expect(saved('b').blue.isLocked).toBe(false);
    expect(saved('a').red.isLocked).toBe(true);
    tapCell('b', 'blue.12');
    expect(saved('b').blue.crossed).toEqual([12]);
  });
});

// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../../lib/theme';
import {
  INITIAL_KNISTER_ROOM,
  knisterRoomReducer,
  type KnisterRoomState,
} from '../logic/knisterRoom';
import { KnisterSumEntry } from './KnisterSumEntry';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe('KnisterSumEntry', () => {
  let root: Root;
  const onSum = vi.fn();
  const show = (state: KnisterRoomState) =>
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <KnisterSumEntry state={state} onSum={onSum} />
        </ThemeProvider>,
      ),
    );
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  const tap = (label: string) => act(() => button(label)!.click());

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    onSum.mockClear();
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('asks for the sum, then shows it and lets it be changed (#2615)', () => {
    const start = knisterRoomReducer(INITIAL_KNISTER_ROOM, {
      type: 'START',
      hostId: 'a',
      ownDice: true,
      players: [{ id: 'a', name: 'Anna' }],
    });
    show(start);
    tap('9');
    expect(onSum).toHaveBeenLastCalledWith(9);

    show(knisterRoomReducer(start, { type: 'SUM', sum: 9, rollCount: 0 }));
    expect(button('8')).toBeUndefined();
    tap('games.knister.room_change_sum');
    tap('9'); // the same number: nothing to change
    expect(onSum).toHaveBeenCalledTimes(1);
    tap('games.knister.room_change_sum');
    tap('8');
    expect(onSum).toHaveBeenLastCalledWith(8);
    expect(button('8')).toBeUndefined();
  });
});

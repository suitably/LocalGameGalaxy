// @vitest-environment happy-dom
/** #1766: card flights end on every device and are not replayed later. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  tabletopReducer,
  type TabletopAction,
  type TabletopGameState,
} from '../../logic/tabletopReducer';
import { hand, table, wid } from '../../logic/__tests__/routineFixture';
import { FlyingCardsLayer } from './FlyingCardsLayer';
import { TabletopSurface } from './TabletopSurface';
import { TabletopScreenView } from '../views/TabletopScreenView';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('../../../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../views/TableGameMenu', () => ({ TableGameMenu: () => null }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const T0 = 1_000_000;
const start = () =>
  table([
    wid('c', { type: 'card', frontContent: { type: 'text', value: 'FACE' }, backContent: {} }),
    wid('h', { type: 'holder', dropTarget: true, childIds: [] }),
    hand('h0', 0, ['c']),
  ]);
const flick: TabletopAction = {
  type: 'ANIMATE_CARD_TO_TABLE',
  payload: { cardId: 'c', targetHolderId: 'h' },
};

let page: HTMLElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['Date'] });
  page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.useRealTimers();
});

describe('card flights', () => {
  it('a new flight drops the ones nobody finished', () => {
    const one = tabletopReducer(start(), flick);
    vi.setSystemTime(T0 + 300);
    const two = tabletopReducer(one, flick);
    expect(two.flyingCards).toHaveLength(2);
    vi.setSystemTime(T0 + 5000);
    expect(tabletopReducer(two, flick).flyingCards).toHaveLength(1);
  });

  it('a board opened later does not replay an old flight', async () => {
    const s = tabletopReducer(start(), flick);
    const layer = (
      <FlyingCardsLayer
        flyingCards={s.flyingCards}
        widgets={s.game.widgets}
        tableWidth={100}
        tableHeight={100}
        onFinishAnimation={() => {}}
      />
    );
    await act(async () => root.render(layer));
    expect(page.childElementCount).toBe(1);
    await act(async () => root.render(null));
    vi.setSystemTime(T0 + 5000);
    await act(async () => root.render(layer));
    expect(page.childElementCount).toBe(0);
  });

  const views: [
    string,
    (s: TabletopGameState, d: (a: TabletopAction) => void) => React.ReactNode,
  ][] = [
    ['spectator', (s, d) => <TabletopSurface state={s} dispatch={d} readOnly />],
    ['TV', (s, d) => <TabletopScreenView state={s} dispatch={d} origin={null} />],
  ];
  it.each(views)('the end of a flight reaches the state on a read-only %s', async (_name, view) => {
    const s = tabletopReducer(start(), flick);
    const sent: TabletopAction[] = [];
    await act(async () => root.render(view(s, (a) => sent.push(a))));
    const canvas = page.querySelector('#tabletop-board-canvas')!;
    await act(async () => {
      for (const el of canvas.children)
        el.dispatchEvent(new Event('animationend', { bubbles: true }));
    });
    expect(sent).toEqual([
      { type: 'FINISH_ANIMATION', payload: { animationId: s.flyingCards[0].id } },
    ]);
  });
});

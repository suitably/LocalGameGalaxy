/** A table surface for the tests of hidden zones: mounts it, drags on it, records what it sends. */
import { act, createElement, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach } from 'vitest';
import { NotifyContext } from '../../../../hooks/notifyContextCore';
import {
  tabletopReducer,
  type TabletopAction,
  type TabletopGameState,
} from '../../logic/tabletopReducer';
import type { HiddenZone, TabletopWidget } from '../../logic/types';
import { TabletopSurface } from './TabletopSurface';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

export const seat = (index: number) =>
  ({ id: `s${index}`, type: 'seat', index, x: 0, y: 0, width: 0, height: 0 }) as TabletopWidget;
export const zone = (id: string, ownerSeat?: number): HiddenZone => ({
  id,
  x: 100,
  y: 100,
  width: 200,
  height: 200,
  ownerSeat,
});
export const start = (zones: HiddenZone[], seats: TabletopWidget[]) =>
  ({
    game: {
      id: 'g',
      name: 'G',
      table: { width: 800, height: 600 },
      widgets: Object.fromEntries(seats.map((s) => [s.id, s])),
      hiddenZones: Object.fromEntries(zones.map((z) => [z.id, z])),
    },
    flyingCards: [],
  }) as unknown as TabletopGameState;

export let page: HTMLElement;
let root: Root;
/** What the surface dispatched. */
export let sent: TabletopAction[];
/** The toasts it showed. */
export let told: string[];
let first: TabletopGameState;
beforeEach(() => {
  page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
  sent = [];
  told = [];
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

export type SurfaceProps = Partial<React.ComponentProps<typeof TabletopSurface>>;
const Table = ({ initial, ...props }: SurfaceProps & { initial: TabletopGameState }) => {
  const [current, dispatch] = useReducer(tabletopReducer, initial);
  const record = (a: TabletopAction) => {
    sent.push(a);
    dispatch(a);
  };
  return createElement(
    NotifyContext.Provider,
    { value: (message) => void told.push(message ?? '') },
    createElement(TabletopSurface, { state: current, dispatch: record, ...props }),
  );
};
export const show = (initial: TabletopGameState, props: SurfaceProps) => {
  first = initial;
  return act(async () => root.render(createElement(Table, { initial, ...props })));
};

export const button = (label: string) => page.querySelector<HTMLElement>(`[aria-label="${label}"]`);
export const press = (
  el: Element,
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {},
) =>
  act(async () => {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        isPrimary: true,
        button: 0,
        clientX: x,
        clientY: y,
        ...init,
      }),
    );
  });
export const drag = async (el: Element, from: [number, number], to: [number, number]) => {
  await press(el, 'pointerdown', ...from);
  await press(document.body, 'pointermove', ...to);
  await press(document.body, 'pointerup', ...to);
};
export const drawLayer = () => page.querySelector('[data-testid="zone-draw-layer"]');
export const handle = (corner: string) =>
  page.querySelector(`[data-testid="zone-handle-${corner}"]`);
export const zones = () =>
  Object.values(sent.reduce(tabletopReducer, first).game.hiddenZones ?? {});

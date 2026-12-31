// @vitest-environment happy-dom
/** #2484: hidden zones are drawn on the table, and moved and resized while playing. */
import { act, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  tabletopReducer,
  type TabletopAction,
  type TabletopGameState,
} from '../../logic/tabletopReducer';
import type { HiddenZone, TabletopWidget } from '../../logic/types';
import { TabletopSurface } from './TabletopSurface';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const seat = (index: number) =>
  ({ id: `s${index}`, type: 'seat', index, x: 0, y: 0, width: 0, height: 0 }) as TabletopWidget;
const zone = (id: string, ownerSeat?: number): HiddenZone => ({
  id,
  x: 100,
  y: 100,
  width: 200,
  height: 200,
  ownerSeat,
});
const start = (zones: HiddenZone[], seats: TabletopWidget[]) =>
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

let page: HTMLElement;
let root: Root;
let sent: TabletopAction[];
let first: TabletopGameState;
beforeEach(() => {
  page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
  sent = [];
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

type SurfaceProps = Partial<React.ComponentProps<typeof TabletopSurface>>;
const Table = ({ initial, ...props }: SurfaceProps & { initial: TabletopGameState }) => {
  const [current, dispatch] = useReducer(tabletopReducer, initial);
  const record = (a: TabletopAction) => {
    sent.push(a);
    dispatch(a);
  };
  return <TabletopSurface state={current} dispatch={record} {...props} />;
};
const show = (initial: TabletopGameState, props: SurfaceProps) => {
  first = initial;
  return act(async () => root.render(<Table initial={initial} {...props} />));
};

const button = (label: string) => page.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const press = (el: Element, type: string, x: number, y: number, init: PointerEventInit = {}) =>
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
const drag = async (el: Element, from: [number, number], to: [number, number]) => {
  await press(el, 'pointerdown', ...from);
  await press(document.body, 'pointermove', ...to);
  await press(document.body, 'pointerup', ...to);
};
const drawLayer = () => page.querySelector('[data-testid="zone-draw-layer"]');
const handle = (corner: string) => page.querySelector(`[data-testid="zone-handle-${corner}"]`);
const zones = () => Object.values(sent.reduce(tabletopReducer, first).game.hiddenZones ?? {});

describe('drawing a hidden zone', () => {
  const openTool = () => act(async () => button('games.tabletop.addHiddenZone')!.click());

  it('the button creates nothing yet; dragging on the table selects the area', async () => {
    await show(start([], [seat(0), seat(1)]), { viewerSeat: 1 });
    await openTool();
    expect(sent).toEqual([]);
    expect(page.textContent).toContain('games.tabletop.drawZoneHint');

    await drag(drawLayer()!, [50, 60], [250, 360]);
    expect(zones()).toHaveLength(1);
    expect(zones()[0]).toMatchObject({ x: 50, y: 60, width: 200, height: 300, ownerSeat: 1 });
    // Drawing ends, and the new zone can be resized at once.
    expect(drawLayer()).toBeNull();
    await drag(handle('se')!, [250, 360], [300, 380]);
    expect(zones()[0]).toMatchObject({ x: 50, y: 60, width: 250, height: 320 });
  });

  it('a tap places a zone there', async () => {
    await show(start([], [seat(0)]), { viewerSeat: 0 });
    await openTool();
    await drag(drawLayer()!, [400, 300], [402, 301]);
    expect(zones()[0]).toMatchObject({ x: 280, y: 210, width: 240, height: 180 });
  });

  it('a second finger drops the draft without a zone', async () => {
    await show(start([], [seat(0)]), { viewerSeat: 0 });
    await openTool();
    await press(drawLayer()!, 'pointerdown', 50, 60);
    await press(document.body, 'pointermove', 90, 100);
    await press(drawLayer()!, 'pointerdown', 300, 300, { pointerId: 2, isPrimary: false });
    await press(document.body, 'pointermove', 200, 200);
    await press(document.body, 'pointerup', 200, 200);
    await press(document.body, 'pointerup', 300, 300, { pointerId: 2, isPrimary: false });
    expect(sent).toEqual([]);
    expect(drawLayer()).not.toBeNull();
  });

  it('Escape and the button end drawing without a zone', async () => {
    await show(start([], [seat(0)]), { viewerSeat: 0 });
    await openTool();
    await press(drawLayer()!, 'pointerdown', 10, 10);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    await press(document.body, 'pointerup', 300, 300);
    expect(drawLayer()).toBeNull();
    await openTool();
    await act(async () => button('games.tabletop.cancelDrawZone')!.click());
    expect(drawLayer()).toBeNull();
    expect(sent).toEqual([]);
  });
});

describe('changing a hidden zone while playing', () => {
  it('the grip moves the own zone and shows its resize handles until a press elsewhere', async () => {
    await show(start([zone('mine', 1)], [seat(0), seat(1)]), { viewerSeat: 1 });
    expect(handle('se')).toBeNull();
    await drag(button('games.tabletop.moveZone')!, [200, 90], [260, 130]);
    expect(sent).toEqual([{ type: 'MOVE_HIDDEN_ZONE', payload: { id: 'mine', dx: 60, dy: 40 } }]);
    expect(zones()[0]).toMatchObject({ x: 160, y: 140, width: 200, height: 200 });
    expect(handle('se')).not.toBeNull();
    await press(document.body, 'pointerdown', 5, 5);
    expect(handle('se')).toBeNull();
  });

  it('a tap on the grip only selects', async () => {
    await show(start([zone('mine', 1)], [seat(1)]), { viewerSeat: 1 });
    await drag(button('games.tabletop.moveZone')!, [200, 90], [202, 91]);
    expect(sent).toEqual([]);
    expect(handle('nw')).not.toBeNull();
  });

  it('local play without seats: the drawn zone can be moved too', async () => {
    await show(start([zone('table')], []), { canDeleteSelection: true });
    await drag(button('games.tabletop.moveZone')!, [200, 90], [210, 100]);
    expect(zones()[0]).toMatchObject({ x: 110, y: 110 });
  });

  it.each<[string, HiddenZone, SurfaceProps]>([
    ['of another seat', zone('z', 0), { viewerSeat: 1 }],
    ['without an owner, on a phone', zone('z'), { viewerSeat: 1 }],
    ['on a spectator device', zone('z', 0), { viewerSeat: null, readOnly: true }],
    ['on the TV', zone('z', 0), { isTvMode: true, canDeleteSelection: true }],
  ])('no grip on a zone %s', async (_name, z, props) => {
    await show(start([z], [seat(0), seat(1)]), props);
    expect(button('games.tabletop.moveZone')).toBeNull();
  });
});

describe('hidden zones and what lies around them', () => {
  it('edit mode lets presses through to the pieces of a revealed zone of another seat', async () => {
    const z = { ...zone('z', 0), revealed: true };
    // The local device sits at the first seat; the zone belongs to the second one.
    await show(start([{ ...z, ownerSeat: 1 }], [seat(0), seat(1)]), {
      canDeleteSelection: true,
      editMode: true,
    });
    const body = [...page.querySelectorAll('div')].find(
      (el) => getComputedStyle(el).zIndex === '4000',
    )!;
    expect(getComputedStyle(body).pointerEvents).toBe('none');
    // Its grip and handles still change it.
    expect(handle('se')).not.toBeNull();
    await drag(button('games.tabletop.moveZone')!, [200, 90], [210, 100]);
    expect(zones()[0]).toMatchObject({ x: 110, y: 110 });
  });

  it('moving a zone keeps the view that is focused on it, a new part focuses again', async () => {
    const sized = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    const high = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
    const transform = () =>
      getComputedStyle(document.getElementById('tabletop-board-canvas')!).transform;
    const initial = start([zone('mine', 1)], [seat(1)]);
    const focused = (x: number, key: string) =>
      show(initial, { viewerSeat: 1, focus: { box: { x, y: 0, width: 200, height: 200 }, key } });
    await focused(0, 'a');
    const before = transform();
    await focused(300, 'a');
    expect(transform()).toBe(before);
    await focused(300, 'b');
    expect(transform()).not.toBe(before);
    sized.mockRestore();
    high.mockRestore();
  });
});

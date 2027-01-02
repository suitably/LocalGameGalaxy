// @vitest-environment happy-dom
/** #2708: dragging over a pile on a mat lights the pile, and the card dropped there joins it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BoardWidgetLayer } from '../components/surface/BoardWidgetLayer';
import type { HolderWidget, TabletopWidget } from '../logic/types';
import { useTabletopEngine } from './useTabletopEngine';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const w = (id: string, extra: object) =>
  ({ id, x: 0, y: 0, width: 80, height: 120, zIndex: 1, ...extra }) as unknown as TabletopWidget;
const widgets: Record<string, TabletopWidget> = {
  mat: w('mat', { type: 'holder', childIds: [], width: 1100, height: 500 }),
  discard: w('discard', { type: 'holder', childIds: [], x: 500, y: 100, hasPileChild: true }),
  pile: w('pile', { type: 'deck', cardIds: [], x: 500, y: 100, isPile: true }),
  card: w('card', { type: 'card', x: 0, y: 600 }),
};
const list = Object.values(widgets);
const onSnapToHolder = vi.fn();

function Table() {
  const engine = useTabletopEngine({
    tableWidth: 1200,
    tableHeight: 1000,
    widgets,
    onMoveWidget: () => {},
    onSnapToHolder,
  });
  return (
    <BoardWidgetLayer
      holders={list.filter((x): x is HolderWidget => x.type === 'holder')}
      widgets={list.filter((x) => x.type !== 'holder')}
      hoveredTargetId={engine.hoveredTargetId}
      draggingId={engine.activeDragId}
      dragFrames={engine.dragFrames}
      obscuredIds={new Set()}
      dispatch={() => {}}
      onPointerDownWidget={engine.handlePointerDownWidget}
      onContextMenuWidget={() => {}}
    />
  );
}

let root: Root;
let page: HTMLElement;
beforeEach(() => {
  onSnapToHolder.mockClear();
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const fire = (target: EventTarget, type: string, clientX: number, clientY: number) =>
  act(async () =>
    target.dispatchEvent(
      new PointerEvent(type, { isPrimary: true, button: 0, clientX, clientY, bubbles: true }),
    ),
  );
const ring = () => page.querySelector<HTMLElement>('[data-drop-target]');

it('the pile on the mat is lit while the card is over it and takes the card', async () => {
  await act(async () => root.render(<Table />));
  await fire(
    page.querySelector('[data-widget-id="card"]')!.firstElementChild!,
    'pointerdown',
    10,
    610,
  );
  await fire(window, 'pointermove', 800, 310);
  expect(ring()).toBeNull();
  await fire(window, 'pointermove', 510, 110);
  expect(ring()?.dataset.dropTarget).toBe('pile');
  await fire(window, 'pointerup', 510, 110);
  expect(onSnapToHolder).toHaveBeenCalledExactlyOnceWith('card', 'pile', expect.any(String));
  expect(ring()).toBeNull();
});

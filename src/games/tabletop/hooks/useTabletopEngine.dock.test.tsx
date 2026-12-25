// @vitest-environment happy-dom
/** #1765: a drop goes into the hand only where a hand dock lies below the table. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TabletopWidget } from '../logic/types';
import { useTabletopEngine } from './useTabletopEngine';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const w = (id: string, extra: object) =>
  ({ id, x: 0, y: 0, width: 80, height: 120, zIndex: 1, ...extra }) as unknown as TabletopWidget;
const widgets = {
  card: w('card', { type: 'card' }),
  hand: w('hand', { type: 'holder', isHand: true, ownerSeat: 0, childIds: [], x: -99999 }),
  pile: w('pile', { type: 'holder', childIds: [], x: 0, y: 600, height: 200, width: 400 }),
};
/** Bottom edge of the table on screen; a dock starts there. */
const BOTTOM = 700;
const surface = Object.assign(document.createElement('div'), {
  getBoundingClientRect: () => ({ bottom: BOTTOM }) as DOMRect,
});

let engine: ReturnType<typeof useTabletopEngine>;
const onSnapToHolder = vi.fn();
const containerRef = { current: surface };
function Table({ dockBelow }: { dockBelow: boolean }) {
  const current = useTabletopEngine({
    tableWidth: 1000,
    tableHeight: 1000,
    widgets,
    handHolderId: 'hand',
    onMoveWidget: () => {},
    onSnapToHolder,
    containerRef,
    dockBelow,
  });
  useEffect(() => {
    engine = current;
  });
  return null;
}

let root: Root;
beforeEach(() => {
  onSnapToHolder.mockClear();
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

const event = (type: string, clientY: number) =>
  new PointerEvent(type, { isPrimary: true, button: 0, clientX: 10, clientY });
/** Drags the card straight down to `clientY` (scale 1) and returns whether the dock was lit. */
async function dropAt(dockBelow: boolean, clientY: number): Promise<boolean> {
  await act(async () => root.render(<Table dockBelow={dockBelow} />));
  const down = event('pointerdown', 10) as unknown as React.PointerEvent;
  await act(async () => engine.handlePointerDownWidget(down, widgets.card));
  await act(async () => window.dispatchEvent(event('pointermove', clientY)));
  const lit = Boolean(engine.dragFrames.get()?.overDock);
  await act(async () => window.dispatchEvent(event('pointerup', clientY)));
  return lit;
}

describe('drop near the bottom of the screen', () => {
  it('the shared table drops into the holder under the piece, also at the very bottom', async () => {
    expect(await dropAt(false, BOTTOM + 5)).toBe(false);
    expect(onSnapToHolder).toHaveBeenCalledExactlyOnceWith('card', 'pile', expect.any(String));
  });

  it('with a dock below, only a release past the edge of the table goes into the hand', async () => {
    expect(await dropAt(true, BOTTOM - 5)).toBe(false);
    expect(onSnapToHolder).toHaveBeenLastCalledWith('card', 'pile', expect.any(String));
    expect(await dropAt(true, BOTTOM + 5)).toBe(true);
    expect(onSnapToHolder).toHaveBeenLastCalledWith('card', 'hand', expect.any(String));
  });
});

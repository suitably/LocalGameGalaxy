/**
 * Which touches move the slider (#2207). Whether the page scrolls instead is up to the browser:
 * `scripts/e2e/sliderTouch.mjs`.
 */
// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScrollSafeSlider } from './ScrollSafeSlider';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let slider: HTMLElement;
const onChange = vi.fn();
const onCommit = vi.fn();

beforeEach(async () => {
  vi.clearAllMocks();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <ScrollSafeSlider
        defaultValue={10}
        onChange={(_, v) => onChange(v)}
        onChangeCommitted={(_, v) => onCommit(v)}
      />,
    ),
  );
  slider = document.querySelector<HTMLElement>('.MuiSlider-root')!;
  // 100 px wide for values 0 to 100: a position is its value.
  slider.getBoundingClientRect = () => new DOMRect(0, 0, 100, 48);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

/** One touch event at `x`/`y` on the rail; returns whether its default was prevented. */
async function touch(type: string, x: number, y: number, init: TouchEventInit = {}) {
  const point = { identifier: 1, clientX: x, clientY: y } as Touch;
  const event = new TouchEvent(type, {
    bubbles: true,
    cancelable: true,
    touches: type === 'touchstart' || type === 'touchmove' ? [point] : [],
    changedTouches: [point],
    ...init,
  });
  await act(async () => slider.querySelector('.MuiSlider-rail')!.dispatchEvent(event));
  return event.defaultPrevented;
}

it('ignores a finger that goes up or down, also when it turns sideways later', async () => {
  await touch('touchstart', 80, 20);
  expect(await touch('touchmove', 82, 0)).toBe(false);
  expect(await touch('touchmove', 30, 0)).toBe(false);
  await touch('touchend', 30, 0);
  expect(onChange).not.toHaveBeenCalled();
  expect(onCommit).not.toHaveBeenCalled();
});

it('sets the value once for a tap, and keeps the mouse events after it away', async () => {
  await touch('touchstart', 80, 20);
  expect(onChange).not.toHaveBeenCalled();
  expect(await touch('touchend', 80, 20)).toBe(true);
  expect(onChange.mock.calls).toEqual([[80]]);
  expect(onCommit.mock.calls).toEqual([[80]]);
});

it('follows a sideways drag and keeps the page still when it drifts', async () => {
  await touch('touchstart', 20, 20);
  await touch('touchmove', 25, 20);
  expect(onChange).not.toHaveBeenCalled();
  expect(await touch('touchmove', 40, 22)).toBe(true);
  expect(await touch('touchmove', 60, 90)).toBe(true);
  await touch('touchend', 60, 90);
  expect(onChange).toHaveBeenLastCalledWith(60);
  expect(onCommit.mock.calls).toEqual([[60]]);
});

it('does not take the touch that stops a scrolling page for a tap', async () => {
  await touch('touchstart', 80, 20, { cancelable: false });
  await touch('touchend', 80, 20);
  expect(onChange).not.toHaveBeenCalled();
});

it('ends a drag the system cancels, so that the next swipe moves nothing', async () => {
  await touch('touchstart', 20, 20);
  await touch('touchmove', 40, 20);
  await touch('touchcancel', 40, 20);
  expect(onCommit.mock.calls).toEqual([[40]]);
  onChange.mockClear();
  await touch('touchstart', 80, 60);
  await touch('touchmove', 80, 20);
  await touch('touchend', 80, 20);
  expect(onChange).not.toHaveBeenCalled();
});

it('leaves the value alone when a second finger comes to zoom', async () => {
  const other = { identifier: 2, clientX: 50, clientY: 20 } as Touch;
  await touch('touchstart', 80, 20);
  await touch('touchstart', 50, 20, { touches: [other, other], changedTouches: [other] });
  await touch('touchend', 80, 20);
  expect(onChange).not.toHaveBeenCalled();
});

it('still sets the value where the mouse is pressed', async () => {
  const press = new MouseEvent('mousedown', { bubbles: true, clientX: 70, clientY: 20 });
  await act(async () => slider.dispatchEvent(press));
  expect(onChange.mock.calls).toEqual([[70]]);
});

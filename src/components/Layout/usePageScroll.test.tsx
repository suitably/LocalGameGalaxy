// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { usePageScroll } from './usePageScroll';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let go: NavigateFunction;
function Page({ game }: { game?: boolean }) {
  const box = usePageScroll<HTMLDivElement>();
  const navigate = useNavigate();
  useEffect(() => {
    go = navigate;
  }, [navigate]);
  return game ? null : <div id="box" ref={box} />;
}
const show = (game = false) =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <Page game={game} />
      </MemoryRouter>,
    ),
  );
const box = () => document.getElementById('box')!;
const scroll = (top: number) => {
  box().scrollTop = top;
  box().dispatchEvent(new Event('scroll'));
};
const navigate = (to: string | number, replace = false) =>
  act(async () => void (typeof to === 'number' ? go(to) : go(to, { replace })));

beforeEach(async () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await show();
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

it.each([false, true])('a new page starts at the top (replace: %s)', async (replace) => {
  scroll(300);
  await navigate('/settings', replace);
  expect(box().scrollTop).toBe(0);
});

it('back and forward return to where the page was', async () => {
  scroll(300);
  await navigate('/settings');
  scroll(120);
  await navigate(-1);
  expect(box().scrollTop).toBe(300);
  await navigate(1);
  expect(box().scrollTop).toBe(120);
});

it('another query on the same page keeps the position', async () => {
  scroll(300);
  await navigate('/?focus=x');
  expect(box().scrollTop).toBe(300);
});

it('back from a game, which has no page box, returns to the position', async () => {
  scroll(300);
  await navigate('/games/sudoku');
  await show(true);
  await show();
  expect(box().scrollTop).toBe(0);
  await navigate(-1);
  expect(box().scrollTop).toBe(300);
});

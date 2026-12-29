// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { usePageScroll } from './usePageScroll';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let go: NavigateFunction;
/** Like `MainLayout`: a game has no page box. */
function Page() {
  const box = usePageScroll<HTMLDivElement>();
  const navigate = useNavigate();
  const game = useLocation().pathname.startsWith('/games/');
  useEffect(() => {
    go = navigate;
  }, [navigate]);
  return game ? null : <div id="box" ref={box} />;
}
const box = () => document.getElementById('box')!;
const scroll = (top: number) => {
  box().scrollTop = top;
  box().dispatchEvent(new Event('scroll'));
};
const navigate = (to: string | number, replace = false) =>
  act(async () => void (typeof to === 'number' ? go(to) : go(to, { replace })));

beforeEach(async () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <Page />
      </MemoryRouter>,
    ),
  );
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
  expect(box()).toBeNull();
  await navigate(-1);
  expect(box().scrollTop).toBe(300);
});

it.each([false, true])('the way home from a game returns to it (replace: %s)', async (replace) => {
  scroll(300);
  await navigate('/games/sudoku');
  await navigate('/', replace);
  expect(box().scrollTop).toBe(300);
});

it('back to an older entry of the hub returns to its last position, which fits its filter', async () => {
  scroll(300);
  await navigate('/games/sudoku');
  await navigate('/');
  scroll(40);
  await navigate(-1);
  await navigate(-1);
  expect(box().scrollTop).toBe(40);
});

it('the way home from the settings returns to it, the settings still open at the top', async () => {
  scroll(300);
  await navigate('/settings');
  expect(box().scrollTop).toBe(0);
  scroll(120);
  await navigate('/settings/games/sudoku');
  expect(box().scrollTop).toBe(0);
  await navigate('/settings');
  expect(box().scrollTop).toBe(0);
  await navigate('/');
  expect(box().scrollTop).toBe(300);
});

it('home on the hub goes to the top, and the next way home too', async () => {
  scroll(300);
  await navigate('/', true);
  expect(box().scrollTop).toBe(0);
  await navigate('/settings');
  await navigate('/');
  expect(box().scrollTop).toBe(0);
});

// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { useHomeNavigation } from './useHomeNavigation';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
function Home() {
  return <button onClick={useHomeNavigation(null, false)} />;
}
async function tapHomeOn(path: string) {
  const router = createMemoryRouter([{ path: '*', element: <Home /> }], { initialEntries: [path] });
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(<RouterProvider router={router} />));
  await act(async () => document.querySelector('button')!.click());
  return router.state;
}
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

it('leads from a game to the hub', async () => {
  const { location, historyAction } = await tapHomeOn('/games/sudoku');
  expect([location.pathname, historyAction]).toEqual(['/', 'PUSH']);
});

it('adds no history entry on the hub', async () => {
  const { location, historyAction } = await tapHomeOn('/');
  expect([location.pathname, historyAction]).toEqual(['/', 'REPLACE']);
});

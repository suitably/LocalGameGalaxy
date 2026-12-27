// @vitest-environment happy-dom
import { act, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { MAIN_CONTENT_ID, usePageFocus } from './usePageFocus';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
function OwnFocus() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return <input ref={ref} />;
}
function Layout() {
  usePageFocus();
  return (
    <>
      <Link id="game" to="/game" />
      <Link id="form" to="/form" />
      <Link id="query" to="/?a=b" />
      <button id="arrow" />
      <div role="dialog">
        <button id="in-dialog" />
      </div>
      <main id={MAIN_CONTENT_ID} tabIndex={-1}>
        <Routes>
          <Route path="/form" element={<OwnFocus />} />
          <Route path="*" element={null} />
        </Routes>
      </main>
    </>
  );
}
const byId = (id: string) => document.getElementById(id)!;
const open = (link: string) => act(async () => byId(link).click());

beforeEach(async () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Layout />
      </MemoryRouter>,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

it('leaves the focus alone on the first page and when only the query changes', async () => {
  expect(document.activeElement).toBe(document.body);
  await open('query');
  expect(document.activeElement).toBe(document.body);
});

it('moves from the body or the header to the main content', async () => {
  byId('arrow').focus();
  await open('game');
  expect(document.activeElement).toBe(byId(MAIN_CONTENT_ID));
});

it('a page that focused a field keeps it', async () => {
  await open('form');
  expect(document.activeElement?.tagName).toBe('INPUT');
});

it('an open dialog keeps the focus', async () => {
  byId('in-dialog').focus();
  await open('game');
  expect(document.activeElement).toBe(byId('in-dialog'));
});

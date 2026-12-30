// @vitest-environment happy-dom
import { act, useRef, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { MAIN_CONTENT_ID } from './usePageFocus';
import { useScreenFocus } from './useScreenFocus';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
const SCREENS: Record<string, ReactNode> = {
  setup: <button id="start" />,
  round: (
    <>
      <h2 id="heading">Round 1</h2>
      <button id="move" />
    </>
  ),
  next: <h3 id="next-heading">Round 2</h3>,
  'control-first': (
    <>
      <button id="first" />
      <h2>Below</h2>
    </>
  ),
  form: <input id="own" autoFocus />,
};
function Game({ screen, dialog }: { screen: string; dialog?: boolean }) {
  useScreenFocus(screen);
  return (
    <>
      <button id="header" />
      <main id={MAIN_CONTENT_ID} tabIndex={-1}>
        <div aria-hidden="true">
          <h2>A game kept in the background</h2>
        </div>
        <section key={screen}>{SCREENS[screen]}</section>
      </main>
      {dialog && (
        <div role="dialog">
          <button id="in-dialog" />
        </div>
      )}
    </>
  );
}
function Card({ open }: { open: boolean }) {
  const card = useRef<HTMLDivElement>(null);
  useScreenFocus(open, card);
  return (
    <main id={MAIN_CONTENT_ID} tabIndex={-1}>
      <h2>Above the card</h2>
      <div id="card" ref={card}>
        {open ? 'secret' : <button id="show" />}
      </div>
    </main>
  );
}
const byId = (id: string) => document.getElementById(id)!;
const render = (node: ReactNode) => act(async () => root.render(node));
const startFrom = async (id: string, node: ReactNode) => {
  byId(id).focus();
  await render(node);
};

beforeEach(async () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await render(<Game screen="setup" />);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

it('leaves the first screen alone', () => {
  expect(document.activeElement).toBe(document.body);
});

it('moves to the heading of each next screen, not to one of a hidden game', async () => {
  await startFrom('start', <Game screen="round" />);
  expect(document.activeElement).toBe(byId('heading'));
  await render(<Game screen="next" />);
  expect(document.activeElement).toBe(byId('next-heading'));
});

it('moves to the main content when a control stands before the heading', async () => {
  await startFrom('start', <Game screen="control-first" />);
  expect(document.activeElement).toBe(byId(MAIN_CONTENT_ID));
});

it('keeps what the new screen or the player focused', async () => {
  await startFrom('start', <Game screen="form" />);
  expect(document.activeElement).toBe(byId('own'));
  await startFrom('header', <Game screen="round" />);
  expect(document.activeElement).toBe(byId('header'));
});

it('waits for a dialog that has the focus', async () => {
  await render(<Game screen="setup" dialog />);
  await startFrom('in-dialog', <Game screen="round" dialog />);
  expect(document.activeElement).toBe(byId('in-dialog'));
  await render(<Game screen="round" />);
  expect(document.activeElement).toBe(byId('heading'));
});

it('stays within a card that turns', async () => {
  await render(<Card open={false} />);
  await startFrom('show', <Card open />);
  expect(document.activeElement).toBe(byId('card'));
});

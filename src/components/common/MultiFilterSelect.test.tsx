/** A screen reader tells the filter dropdowns apart by their label (#2427). */
// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { MultiFilterSelect } from './MultiFilterSelect';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;

/** The texts of the elements `aria-labelledby` points to: the accessible name. */
const nameOf = (el: Element) =>
  (el.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
    .trim();

const dropdowns = () => [...document.querySelectorAll('[role="combobox"]')];

const filter = (label: string, options: string[]) => (
  <MultiFilterSelect
    label={label}
    options={options}
    value={[]}
    onChange={() => {}}
    minWidth={108}
    maxWidth={160}
  />
);

beforeEach(async () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <>
        {filter('Language', ['English', 'French'])}
        {filter('Genre', ['Pop', 'Rock'])}
      </>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

it('names each dropdown after its own label', () => {
  expect(dropdowns().map(nameOf)).toEqual(['Language', 'Genre']);
});

it('names the open list after the label too', async () => {
  await act(async () => {
    dropdowns()[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  });
  const list = document.querySelector('[role="listbox"]')!;
  expect(list.textContent).toContain('Rock');
  expect(nameOf(list)).toBe('Genre');
});

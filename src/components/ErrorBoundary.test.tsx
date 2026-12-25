// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';
import { FeedbackDialog } from './feedback/FeedbackDialog';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

let root: Root;
let broken = true;
const Game = () => {
  if (broken) throw new TypeError("Cannot read properties of undefined (reading 'players')");
  return <p>game</p>;
};
const show = (dialog: boolean) =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/games/kniffel']}>
        <ErrorBoundary componentName="kniffel">
          <Game />
        </ErrorBoundary>
        {dialog && <FeedbackDialog />}
      </MemoryRouter>,
    ),
  );
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;
const click = (text: string) => act(async () => button(text).click());

beforeEach(() => {
  broken = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

it('says what to do in the app language, the raw message only in the details', async () => {
  await show(false);
  const alert = document.querySelector('[role="alert"]')!;
  expect(alert.textContent).toContain('common.crash.title');
  expect(alert.textContent).not.toContain('kniffel');
  const details = alert.querySelector('details')!;
  expect(details.open).toBe(false);
  expect(details.textContent).toContain('Cannot read properties');
});

it('tries again, reloads or leads to the start page', async () => {
  const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
  const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {});
  await show(false);
  await click('common.reloadPage');
  expect(reload).toHaveBeenCalledOnce();
  await click('common.home');
  expect(assign).toHaveBeenCalledWith('/');
  broken = false;
  await click('common.retry');
  expect(document.body.textContent).toBe('game');
});

it('opens the report filled in with the error', async () => {
  await show(true);
  await click('feedback.title');
  const [title] = document.querySelectorAll<HTMLInputElement>('[role="dialog"] input');
  const text = document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!;
  expect(title.value).toBe('Crash in kniffel: TypeError');
  expect(text.value).toContain('The app crashed in "kniffel".');
  expect(text.value).toContain(
    "TypeError: Cannot read properties of undefined (reading 'players')",
  );
});

it('leads to the form on GitHub where no dialog is mounted', async () => {
  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  await show(false);
  await click('feedback.title');
  const url = new URL(String(open.mock.calls[0][0]));
  expect(url.origin + url.pathname).toBe('https://github.com/suitably/LocalGameGalaxy/issues/new');
  expect(url.searchParams.get('what')).toContain('TypeError');
});

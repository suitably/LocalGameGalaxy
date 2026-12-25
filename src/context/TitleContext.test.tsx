// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { TitleProvider } from './TitleContext';
import { usePageTitle } from './titleContextCore';
import i18n from '../lib/i18n';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const Page = ({ title }: { title: string }) => {
  usePageTitle(title);
  return null;
};

it('names the tab after the page and after the app without one (#1393)', async () => {
  const root = createRoot(document.createElement('div'));
  const show = (page: React.ReactNode) =>
    act(async () => root.render(<TitleProvider>{page}</TitleProvider>));
  await show(<Page title="Sudoku" />);
  expect(document.title).toBe('Sudoku – Nexumia');
  await show(null);
  expect(document.title).toBe('Nexumia');
  await act(async () => root.unmount());
});

it('the page language follows the app language (#1393)', () => {
  expect(document.documentElement.lang).toBe('en');
  i18n.emit('languageChanged', 'de');
  expect(document.documentElement.lang).toBe('de');
});

// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useTheme } from '@mui/material/styles';
import { expect, it } from 'vitest';
import { ColorModeProvider } from './ColorModeProvider';
import { storage, STORAGE_KEYS } from '../lib/storage';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const Mode = () => <output>{useTheme().palette.mode}</output>;

it('prints in the light colours and returns to the chosen ones (#1670)', async () => {
  storage.set(STORAGE_KEYS.COLOR_MODE, 'dark');
  const box = document.createElement('div');
  const root = createRoot(box);
  await act(async () =>
    root.render(
      <ColorModeProvider>
        <Mode />
      </ColorModeProvider>,
    ),
  );
  expect(box.textContent).toBe('dark');
  // without `await`: the page is printed as it is when the listeners return
  act(() => {
    window.dispatchEvent(new Event('beforeprint'));
    expect(box.textContent).toBe('light');
  });
  await act(async () => void window.dispatchEvent(new Event('afterprint')));
  expect(box.textContent).toBe('dark');
  expect(storage.get(STORAGE_KEYS.COLOR_MODE)).toBe('dark');
  await act(async () => root.unmount());
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import boot from '../../public/color-mode.js?raw';
import { STORAGE_KEYS } from './storage';
import { darkTokens, lightTokens } from './themeTokens';

const run = (stored: string | null) => {
  const setRoot = vi.fn();
  const setMeta = vi.fn();
  const getItem = vi.fn(() => stored);
  vi.stubGlobal('window', { localStorage: { getItem } });
  vi.stubGlobal('document', {
    documentElement: { setAttribute: setRoot },
    querySelectorAll: () => [{ setAttribute: setMeta }],
  });
  new Function(boot)();
  expect(getItem).toHaveBeenCalledWith(STORAGE_KEYS.COLOR_MODE);
  return { setRoot, setMeta };
};

afterEach(() => vi.unstubAllGlobals());

describe('colour mode before the app mounts', () => {
  it.each([
    ['light', lightTokens],
    ['dark', darkTokens],
  ])('applies a stored %s setting', (mode, tokens) => {
    const { setRoot, setMeta } = run(mode);
    expect(setRoot).toHaveBeenCalledWith('data-color-mode', mode);
    expect(setMeta).toHaveBeenCalledWith('content', tokens.bg.canvas);
  });

  it.each([null, 'system', 'nonsense'])('leaves %s to the media query', (stored) => {
    expect(run(stored).setRoot).not.toHaveBeenCalled();
  });
});

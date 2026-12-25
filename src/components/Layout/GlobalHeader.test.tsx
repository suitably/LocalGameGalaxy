// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobalHeader } from './GlobalHeader';
import { LayoutProvider } from '../../context/LayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { BackgroundPlayerProvider } from '../../context/BackgroundPlayerContext';
import { GameSettingsProvider } from '../../context/GameSettingsContext';
import { storage } from '../../lib/storage';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
const screen = vi.hoisted(() => ({ phone: true }));
vi.mock('../../hooks/useBreakpoint', () => ({
  useIsPhone: () => screen.phone,
  useIsDesktop: () => !screen.phone,
  useIsShortLandscape: () => false,
}));

const Path = () => {
  const { pathname, search, hash } = useLocation();
  return <output>{pathname + search + hash}</output>;
};

describe('GlobalHeader', () => {
  let cleanup = () => {};
  const opened = vi.fn();
  const icon = () => document.getElementById('feedback-button');
  const button = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const show = async (path: string, phone: boolean) => {
    screen.phone = phone;
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    cleanup = () => {
      act(() => root.unmount());
      container.remove();
    };
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={[path]}>
          <TitleProvider>
            <LayoutProvider>
              <GameSettingsProvider resolveGame={() => undefined}>
                <BackgroundPlayerProvider>
                  <GlobalHeader />
                  <Path />
                </BackgroundPlayerProvider>
              </GameSettingsProvider>
            </LayoutProvider>
          </TitleProvider>
        </MemoryRouter>,
      ),
    );
  };

  beforeEach(() => {
    storage.clear();
    opened.mockClear();
    window.addEventListener('feedback:open', opened);
  });
  afterEach(() => {
    cleanup();
    window.removeEventListener('feedback:open', opened);
  });

  it('the way back from the settings keeps the room of an invite link (#1580)', async () => {
    const lobby = '/party#/party?room=AB12CD&key=secret';
    await show(lobby, true);
    await act(async () => button('settings.title')?.click());
    expect(document.querySelector('output')?.textContent).toBe('/settings');
    await act(async () => button('common.back')?.click());
    expect(document.querySelector('output')?.textContent).toBe(lobby);
  });

  // "Report a problem" (#1287)
  it.each([
    ['/', true],
    ['/', false],
    ['/games/kniffel', false],
  ])('opens the dialog without a token and stays on %s (phone: %s)', async (path, phone) => {
    await show(path, phone);
    await act(async () => icon()?.click());
    expect(opened).toHaveBeenCalledOnce();
    expect(document.querySelector('output')?.textContent).toBe(path);
  });

  it('moves into the menu on phones while a game is open', async () => {
    await show('/games/kniffel', true);
    expect(icon()).toBeNull();
    const menu = document.querySelector<HTMLElement>('[aria-label="common.a11y.menu"]');
    await act(async () => menu?.click());
    const entry = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].at(-1);
    expect(entry?.textContent).toBe('feedback.title');
    await act(async () => entry?.click());
    expect(opened).toHaveBeenCalledOnce();
  });
});

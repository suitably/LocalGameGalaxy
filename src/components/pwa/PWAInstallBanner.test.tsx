// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PWAInstallBanner } from './PWAInstallBanner';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';

describe('PWAInstallBanner', () => {
  let unmount = () => {};
  const mount = () => {
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    act(() => root.render(<PWAInstallBanner />));
    unmount = () => {
      act(() => root.unmount());
      container.remove();
    };
  };
  const shown = () => document.body.textContent?.includes('app.install_pwa_hub_banner') ?? false;
  const close = () =>
    act(() => document.querySelector<HTMLElement>('[aria-label="common.close"]')?.click());

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
  });
  afterEach(() => {
    unmount();
    vi.restoreAllMocks();
  });

  it('stays closed in a new tab (#2205)', () => {
    mount();
    expect(shown()).toBe(true);
    close();
    expect(shown()).toBe(false);

    unmount();
    // What a new tab starts with: the same localStorage, an empty sessionStorage
    sessionStorage.clear();
    mount();
    expect(shown()).toBe(false);
  });

  it('comes back as long as nobody closed it', () => {
    mount();
    unmount();
    mount();
    expect(shown()).toBe(true);
  });
});

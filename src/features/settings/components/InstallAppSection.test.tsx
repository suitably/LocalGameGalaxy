// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstallAppSection } from './InstallAppSection';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

/** The browser's offer; like the real one it can be shown once. */
function offerInstall(outcome: 'accepted' | 'dismissed') {
  const prompt = vi.fn(() => Promise.resolve());
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    platforms: ['web'],
    prompt,
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  });
  act(() => void window.dispatchEvent(event));
  return prompt;
}

describe('InstallAppSection', () => {
  let unmount = () => {};
  const mount = () => {
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    act(() => root.render(<InstallAppSection />));
    unmount = () => {
      act(() => root.unmount());
      container.remove();
    };
  };
  const button = () => document.querySelector<HTMLElement>('#settings-section-install-app button');

  afterEach(() => {
    unmount();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
  });

  it('is hidden when the browser offers no installation', () => {
    mount();
    expect(button()).toBeNull();
  });

  it('uses an offer the browser made before the page was opened (#2205)', async () => {
    const prompt = offerInstall('accepted');
    mount();
    await act(async () => button()?.click());
    expect(prompt).toHaveBeenCalledOnce();
    expect(button()).toBeNull();
  });

  it('drops a declined offer and shows again with the next one', async () => {
    offerInstall('dismissed');
    mount();
    await act(async () => button()?.click());
    expect(button()).toBeNull();
    const next = offerInstall('dismissed');
    await act(async () => button()?.click());
    expect(next).toHaveBeenCalledOnce();
  });
});

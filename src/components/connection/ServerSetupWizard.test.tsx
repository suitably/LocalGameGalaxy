// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { localeT } from '../../lib/testing/localeT';
import { ServerSetupWizard } from './ServerSetupWizard';

const en = localeT('en');

vi.mock('react-i18next', async () => {
  const { localeT } = await import('../../lib/testing/localeT');
  return { useTranslation: () => ({ t: localeT('en'), i18n: { language: 'en' } }) };
});

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) Chrome/140 Mobile';

describe('ServerSetupWizard', () => {
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    storage.set(STORAGE_KEYS.HELPER_TOKEN, 'master-token-1234');
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    storage.remove(STORAGE_KEYS.HELPER_TOKEN);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  const render = async (userAgent: string) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    act(() => root.render(<ServerSetupWizard />));
    await settle();
  };
  const text = () => document.body.textContent ?? '';
  const radios = () => [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const nameOf = (el: Element) =>
    document.getElementById(el.getAttribute('aria-labelledby')!)?.textContent;
  const checked = () => nameOf(radios().find((r) => r.checked)!);
  const click = async (el: HTMLElement) => {
    act(() => el.click());
    await settle();
  };
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;
  const title = (option: string) => en(`server.setup.options.${option}.title`);

  it('offers apps first and the always-on server last, as one named radio group', async () => {
    await render(WINDOWS);
    expect(radios().map(nameOf)).toEqual(['device', 'computer', 'always_on'].map(title));
    expect(document.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe(
      en('server.setup.dialog_title'),
    );
  });

  it('preselects the computer on Windows and links its package, without a token', async () => {
    await render(WINDOWS);
    expect(checked()).toBe(title('computer'));
    expect(document.querySelector('a[href$="nexumia-server-win.zip"]')).not.toBeNull();
    expect(document.querySelectorAll('ol > li')).toHaveLength(3);
    expect(text()).toContain(en('server.setup.autodetect.status_not_found'));
    expect(text()).not.toContain('master-token-1234');
  });

  it('says on Android what does not run there, searches no server and leads to a computer', async () => {
    await render(ANDROID);
    expect(checked()).toBe(title('device'));
    expect(text()).toContain(en('server.setup.rooms_only.text'));
    expect(text()).not.toContain(en('server.setup.autodetect.status_not_found'));
    await click(button(en('server.setup.rooms_only.use_computer')));
    expect(checked()).toBe(title('computer'));
    expect(text()).not.toContain(en('server.setup.autodetect.status_not_found'));
  });

  it('keeps the master token of the always-on server behind "Advanced"', async () => {
    await render(WINDOWS);
    await click(radios()[2]);
    const codes = () => [...document.querySelectorAll('code')].map((c) => c.textContent);
    expect(codes()).toEqual(['docker compose up -d']);
    await click(button(en('server.setup.advanced.title')));
    expect(codes()).toContain('master-token-1234');
    await click(button(en('server.setup.names.terminal')));
    expect(codes()[0]).toContain('quick-install.sh | TOKEN="master-token-1234" bash');
  });

  it.each([
    ['Android says where to connect', ANDROID, true],
    ['Windows needs no such hint', WINDOWS, false],
  ])('after config.json was saved, %s', async (_, userAgent, hint) => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await render(userAgent);
    await click(radios()[2]);
    await click(button(en('server.setup.advanced.title')));
    expect(text()).not.toContain(en('server.setup.advanced.config_saved'));
    await click(button(en('server.setup.download_config')));
    expect(text().includes(en('server.setup.advanced.config_saved'))).toBe(hint);
    expect(storage.get(STORAGE_KEYS.HELPER_URL)).toBe(hint ? '' : 'http://localhost:3000');
    storage.remove(STORAGE_KEYS.HELPER_URL);
  });
});

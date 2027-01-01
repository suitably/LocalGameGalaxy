// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { localeT } from '../../lib/testing/localeT';
import { ServerSetupWizard } from './ServerSetupWizard';
import { savedConfigToken } from './setup/setupToken';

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
    [
      STORAGE_KEYS.HELPER_TOKEN,
      STORAGE_KEYS.SETUP_TOKEN_DRAFT,
      STORAGE_KEYS.COMPOSE_GENERATOR,
    ].forEach((key) => storage.remove(key));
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

  describe('always-on server set up from a phone (#2582)', () => {
    const openAlwaysOn = async (userAgent: string, compose?: Record<string, unknown>) => {
      if (compose) storage.setJson(STORAGE_KEYS.COMPOSE_GENERATOR, compose);
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      await render(userAgent);
      await click(radios()[2]);
    };
    const pairStep = () => document.querySelectorAll('ol > li')[2].textContent;
    const elsewhere = (port: number) => en('server.setup.pair_elsewhere', { port });
    const copyButton = () =>
      document.querySelector<HTMLElement>(
        `code + button[aria-label="${en('server.setup.copy')}"]`,
      )!;
    const roomsOnly = { melodiq: false, notes: false, tabletop: false, signaling: true };

    it('Docker: a computer can be connected to localhost, a phone asks for the address', async () => {
      await openAlwaysOn(WINDOWS);
      expect(button(en('settings.compose_apply'))).toBeDefined();
      expect(text()).toContain(en('server.setup.other_device'));
      act(() => root.unmount());
      root = createRoot(document.body.appendChild(document.createElement('div')));

      await openAlwaysOn(ANDROID, { port: 3100 });
      expect(button(en('settings.compose_apply'))).toBeUndefined();
      expect(pairStep()).toContain(elsewhere(3100));
      expect(text()).not.toContain(en('server.setup.other_device'));
    });

    it('terminal: a phone asks for the address instead of pointing at a search', async () => {
      await openAlwaysOn(ANDROID);
      await click(button(en('server.setup.names.terminal')));
      expect(pairStep()).toContain(elsewhere(3000));
      expect(pairStep()).not.toContain(en('server.setup.terminal.pair'));
    });

    it.each([
      ['8000, which the app derives from the server', { signalingPort: 8000 }, false],
      ['another port', { signalingPort: 8100 }, true],
      ['no server next to it', { ...roomsOnly, signalingPort: 8000 }, true],
    ])('names the connection service address for %s', async (_, compose, named) => {
      await openAlwaysOn(ANDROID, { signaling: true, ...compose });
      const port = compose.signalingPort;
      expect(pairStep()!.includes(en('server.setup.docker.signaling_elsewhere', { port }))).toBe(
        named,
      );
    });

    it.each([
      ['saved compose file', ANDROID, 'master-token-1234'],
      ['saved compose file on a computer', WINDOWS, ''],
    ])('token for the connect form: %s', async (_, userAgent, kept) => {
      await openAlwaysOn(userAgent);
      expect(savedConfigToken()).toBe('');
      await click(button(en('settings.compose_download')));
      expect(savedConfigToken()).toBe(kept);
    });

    it.each([
      ['compose file', 'docker', 'master-token-1234'],
      ['terminal command', 'terminal', 'master-token-1234'],
    ])('keeps the token of the copied %s', async (_, tool, kept) => {
      const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      await openAlwaysOn(ANDROID);
      if (tool === 'terminal') await click(button(en('server.setup.names.terminal')));
      const press = () =>
        click(tool === 'terminal' ? copyButton() : button(en('server.setup.copy')));
      writeText.mockRejectedValueOnce(new Error('blocked'));
      await press();
      expect(savedConfigToken()).toBe('');
      await press();
      expect(writeText.mock.lastCall![0]).toContain(kept);
      expect(savedConfigToken()).toBe(kept);
    });

    it('keeps the token when the text is copied by hand', async () => {
      await openAlwaysOn(ANDROID);
      const copy = new Event('copy', { bubbles: true });
      act(
        () => void document.querySelector('[aria-label="docker-compose.yml"]')!.dispatchEvent(copy),
      );
      expect(savedConfigToken()).toBe('master-token-1234');
    });

    it('keeps no token for a compose file without the server', async () => {
      await openAlwaysOn(ANDROID, roomsOnly);
      expect(pairStep()).not.toContain(elsewhere(3000));
      await click(button(en('settings.compose_download')));
      expect(savedConfigToken()).toBe('');
    });
  });
});

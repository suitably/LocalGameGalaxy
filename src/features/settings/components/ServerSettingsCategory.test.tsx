// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getHelperToken,
  getHelperUrl,
  setHelperActive,
  setHelperToken,
  setHelperUrl,
} from '../../../lib/companion/companionSettings';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { localeT } from '../../../lib/testing/localeT';
import type { SettingsHighlight } from '../../../lib/settingsRoutes';
import { ServerSettingsCategory } from './ServerSettingsCategory';

vi.mock('react-i18next', async () => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const en = localeT('en');
  const t = (key: string, o?: Record<string, unknown>) =>
    en(typeof o?.count === 'number' && en(key) === key ? `${key}_other` : key, o);
  const value = { t, i18n: { language: 'en' } };
  return { useTranslation: () => value };
});

const en = localeT('en');
const NAS = 'http://192.168.1.20:3000';

/** One Nexumia server at `url` that accepts `token`; every other address does not answer. */
const stubServer = (url: string | null, token = 'key') =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const target = new URL(String(input));
      if (!url || target.origin !== url) throw new TypeError('Failed to fetch');
      if (target.pathname === '/api/pair') return new Response(JSON.stringify({ token }));
      if (new Headers(init?.headers).get('Authorization') !== `Bearer ${token}`)
        return new Response('{"error":"Unauthorized"}', { status: 401 });
      if (target.pathname === '/api/status') return new Response('{"count":214}');
      if (target.pathname === '/api/config/directories') return new Response('["/music"]');
      return new Response('{}', { status: 404 });
    }),
  );

describe('ServerSettingsCategory', () => {
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    [STORAGE_KEYS.HELPER_URL, STORAGE_KEYS.HELPER_TOKEN, STORAGE_KEYS.HELPER_ACTIVE].forEach((k) =>
      storage.remove(k),
    );
    vi.unstubAllGlobals();
  });

  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  const render = async (highlight?: SettingsHighlight) => {
    act(() =>
      root.render(
        <MemoryRouter>
          <ServerSettingsCategory highlight={highlight} />
        </MemoryRouter>,
      ),
    );
    await settle();
  };
  const text = () => document.body.textContent ?? '';
  const statusLine = () => document.querySelector('[role="status"]')?.textContent;
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  const press = async (label: string) => {
    act(() => button(label)!.click());
    await settle();
  };
  const type = (label: string, value: string) => {
    const field = [...document.querySelectorAll('label')].find((l) => l.textContent === label)!;
    const input = document.getElementById(field.htmlFor) as HTMLInputElement;
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    act(() => {
      set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const submit = async () => {
    act(() => {
      document
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await settle();
  };

  it('a fresh device reads as normal and offers both ways to a server', async () => {
    stubServer(null);
    await render();
    expect(statusLine()).toBe(en('server.status.none'));
    expect(button(en('server.connect.open'))).toBeDefined();
    expect(button(en('server.setup_new'))).toBeDefined();
    expect(text()).not.toContain('Failed to fetch');
    expect(text()).not.toContain(en('server.directories.title'));
    expect(text()).not.toContain(en('server.admin.title'));
    // The network settings are there, closed.
    expect(text()).toContain(en('settings.network_title'));
    expect(text()).not.toContain(en('turn.title'));
  });

  it('an unpaired server on this device is a hint, not an error', async () => {
    stubServer('http://localhost:3000');
    await render();
    expect(statusLine()).toBe(en('server.status.local'));
    expect(text()).not.toContain('Unauthorized');
  });

  it('connects with address and token and then shows the sections of the server', async () => {
    stubServer(NAS);
    await render();
    await press(en('server.connect.open'));
    type(en('server.connect.address'), '192.168.1.20:3000');
    type(en('server.token'), 'key');
    await submit();
    expect(statusLine()).toBe('Connected to 192.168.1.20 · 214 songs');
    expect([getHelperUrl(), getHelperToken()]).toEqual([NAS, 'key']);
    expect(document.querySelector('form')).toBeNull();
    expect(text()).toContain(en('server.directories.title'));
    expect(text()).toContain(en('server.preferences.title'));
    expect(text()).toContain(en('server.usdb.title'));
    expect(text()).toContain(en('server.admin.title'));
  });

  it('connects with a pasted pairing link', async () => {
    stubServer(NAS, 'from-the-server');
    await render();
    await press(en('server.connect.open'));
    type(
      en('server.connect.address'),
      `https://games.example/settings/connectivity?pair=${encodeURIComponent(NAS)}&code=XY`,
    );
    await submit();
    expect(statusLine()).toContain('Connected to 192.168.1.20');
    expect(getHelperToken()).toBe('from-the-server');
  });

  it('a failed attempt says why and keeps the connection that works', async () => {
    setHelperUrl(NAS);
    setHelperToken('key');
    stubServer(NAS);
    await render();
    await press(en('server.connect.change'));
    type(en('server.connect.address'), '192.168.1.99:3000');
    await submit();
    expect(document.querySelector('form [role="alert"]')?.textContent).toContain('192.168.1.99');
    expect(getHelperUrl()).toBe(NAS);
    expect(statusLine()).toContain('Connected to 192.168.1.20');
  });

  it('a server that was set up and does not answer is reported with its form open', async () => {
    setHelperUrl(NAS);
    setHelperToken('key');
    stubServer(null);
    await render();
    expect(statusLine()).toContain('192.168.1.20 does not answer');
    expect(document.querySelector('form')).not.toBeNull();
    expect(text()).not.toContain(en('server.directories.title'));
  });

  it('a switched-off server is not an error and keeps its address', async () => {
    setHelperUrl(NAS);
    setHelperToken('key');
    setHelperActive(false);
    stubServer(NAS);
    await render();
    expect(statusLine()).toBe(en('server.status.none'));
    await press(en('server.connect.open'));
    await submit();
    expect(statusLine()).toContain('Connected to 192.168.1.20');
  });

  it('a link to the network settings opens them, without a red state for an unused service', async () => {
    stubServer(null);
    await render('signaling');
    for (const key of ['settings.invite_address_label', 'signaling.title', 'stun.title'])
      expect(text()).toContain(en(key));
    expect(text()).toContain(en('turn.title'));
    expect(text()).toContain(en('settings.signaling_unused'));
    expect(document.querySelector('.MuiChip-colorError')).toBeNull();
  });
});

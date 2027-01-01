// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  getHelperToken,
  getHelperUrl,
  setHelperActive,
  setHelperToken,
  setHelperUrl,
} from '../../../lib/companion/companionSettings';
import { keepConfigToken } from '../../../components/connection/setup/setupToken';
import { en, NAS, stubServer, setupConnectivityPage } from './connectivityPageHarness';

vi.mock('react-i18next', async () => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const en = localeT('en');
  const t = (key: string, o?: Record<string, unknown>) =>
    en(typeof o?.count === 'number' && en(key) === key ? `${key}_other` : key, o);
  const value = { t, i18n: { language: 'en' } };
  return { useTranslation: () => value };
});

describe('ServerSettingsCategory', () => {
  const { settle, render, text, statusLine, button, press, valueOf, type, submit } =
    setupConnectivityPage();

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

  it('offers the token of a saved config.json once another address is entered (#2577)', async () => {
    setHelperUrl('http://192.168.1.99:3000');
    setHelperToken('old');
    keepConfigToken('key');
    stubServer(NAS);
    await render();
    expect(valueOf(en('server.token'))).toBe('old');
    type(en('server.connect.address'), NAS);
    expect(valueOf(en('server.token'))).toBe('key');
    expect(text()).toContain(en('server.connect.token_from_config'));
    await submit();
    expect([getHelperUrl(), getHelperToken()]).toEqual([NAS, 'key']);
  });

  it.each([
    ['the stored server typed without its scheme', '192.168.1.99:3000'],
    ['the stored server with a slash at the end', 'http://192.168.1.99:3000/'],
    ['a connection link that brings its own token', `${NAS}/?server=${NAS}&token=link-key`],
  ])('does not offer the token of a saved config.json for %s', async (_, address) => {
    setHelperUrl('http://192.168.1.99:3000');
    setHelperToken('old');
    keepConfigToken('key');
    stubServer(null);
    await render();
    type(en('server.connect.address'), address);
    expect(valueOf(en('server.token'))).toBe('old');
    expect(text()).not.toContain(en('server.connect.token_from_config'));
  });

  it('an open form follows a config.json saved again with a new token', async () => {
    keepConfigToken('first');
    stubServer(null);
    await render();
    await press(en('server.connect.open'));
    type(en('server.connect.address'), NAS);
    expect(valueOf(en('server.token'))).toBe('first');
    await press(en('server.setup_new'));
    keepConfigToken('second');
    act(() => {
      document
        .querySelector('[role="dialog"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();
    expect(valueOf(en('server.token'))).toBe('second');
  });

  it('a typed token wins over the one of a saved config.json', async () => {
    keepConfigToken('from-config');
    stubServer(NAS);
    await render();
    await press(en('server.connect.open'));
    type(en('server.token'), 'key');
    type(en('server.connect.address'), NAS);
    expect(valueOf(en('server.token'))).toBe('key');
    expect(text()).not.toContain(en('server.connect.token_from_config'));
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

  it('finds a server that was started meanwhile when somebody comes back', async () => {
    setHelperUrl(NAS);
    setHelperToken('key');
    stubServer(null);
    await render();
    expect(statusLine()).toContain('192.168.1.20 does not answer');
    stubServer(NAS);
    act(() => void window.dispatchEvent(new Event('focus')));
    await settle();
    expect(statusLine()).toContain('Connected to 192.168.1.20');
  });

  it('a server without Melodiq shows no access keys, which it does not have', async () => {
    setHelperUrl(NAS);
    setHelperToken('key');
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
      new URL(String(input)).pathname === '/api/tabletop/status'
        ? new Response('{"gameCount":0,"directories":[]}')
        : new Response('{}', { status: 404 }),
    );
    await render();
    expect(statusLine()).toBe('Connected to 192.168.1.20');
    expect(text()).toContain(en('settings.companion_tabletop_dir_title'));
    expect(text()).not.toContain(en('server.admin.title'));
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

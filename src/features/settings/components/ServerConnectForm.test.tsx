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
import { en, NAS, stubServer, setupConnectivityPage } from './connectivityPageHarness';

vi.mock('react-i18next', async () => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const en = localeT('en');
  const t = (key: string, o?: Record<string, unknown>) =>
    en(typeof o?.count === 'number' && en(key) === key ? `${key}_other` : key, o);
  const value = { t, i18n: { language: 'en' } };
  return { useTranslation: () => value };
});

describe('ServerConnectForm on the Connectivity page', () => {
  const { settle, render, statusLine, press, valueOf, type, submit } = setupConnectivityPage();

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

  it('keeps what was typed when the connection is switched on in the same form', async () => {
    setHelperUrl(NAS);
    setHelperToken('old');
    setHelperActive(false);
    stubServer(null);
    await render();
    await press(en('server.connect.open'));
    type(en('server.connect.address'), '192.168.1.30:3000');
    type(en('server.token'), 'typed');
    act(() => document.querySelector<HTMLInputElement>('form input[type="checkbox"]')!.click());
    await settle();
    expect(valueOf(en('server.connect.address'))).toBe('192.168.1.30:3000');
    expect(valueOf(en('server.token'))).toBe('typed');
  });

  it('keeps what was typed when the first look for a server ends', async () => {
    let answer = (_: Response) => {};
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (answer = resolve)));
    await render();
    await press(en('server.connect.open'));
    type(en('server.connect.address'), '192.168.1.30:3000');
    type(en('server.token'), 'typed');
    answer(new Response('{}', { status: 401 }));
    await settle();
    expect(statusLine()).toBe(en('server.status.local'));
    expect(valueOf(en('server.connect.address'))).toBe('192.168.1.30:3000');
    expect(valueOf(en('server.token'))).toBe('typed');
  });

  it('an answer after the form was closed does not replace the connection', async () => {
    setHelperUrl(NAS);
    setHelperToken('key');
    stubServer(NAS);
    await render();
    await press(en('server.connect.change'));
    type(en('server.connect.address'), '192.168.1.30:3000');
    let answer = (_: Response) => {};
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (answer = resolve)));
    await submit();
    await press(en('server.connect.change'));
    answer(new Response('{"count":1}'));
    await settle();
    expect(getHelperUrl()).toBe(NAS);
  });
});

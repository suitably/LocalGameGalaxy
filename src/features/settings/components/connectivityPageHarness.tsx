import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import { afterEach, beforeEach, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { appTheme } from '../../../lib/theme';
import { localeT } from '../../../lib/testing/localeT';
import type { SettingsHighlight } from '../../../lib/settingsRoutes';
import { ServerSettingsCategory } from './ServerSettingsCategory';

export const en = localeT('en');
export const NAS = 'http://192.168.1.20:3000';

/** One Nexumia server at `url` that accepts `token`; every other address does not answer. */
export const stubServer = (url: string | null, token = 'key') =>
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

/** Renders the Connectivity page for each test of the calling suite and drives it like a person. */
export function setupConnectivityPage() {
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    [
      STORAGE_KEYS.HELPER_URL,
      STORAGE_KEYS.HELPER_TOKEN,
      STORAGE_KEYS.HELPER_ACTIVE,
      STORAGE_KEYS.SETUP_TOKEN_DRAFT,
    ].forEach((k) => storage.remove(k));
    vi.unstubAllGlobals();
  });

  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  const render = async (highlight?: SettingsHighlight) => {
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <MemoryRouter>
            <ServerSettingsCategory highlight={highlight} />
          </MemoryRouter>
        </ThemeProvider>,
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
  const inputOf = (label: string) => {
    const field = [...document.querySelectorAll('label')].find((l) => l.textContent === label)!;
    return document.getElementById(field.htmlFor) as HTMLInputElement;
  };
  const valueOf = (label: string) => inputOf(label).value;
  const type = (label: string, value: string) => {
    const input = inputOf(label);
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

  return { settle, render, text, statusLine, button, press, valueOf, type, submit };
}

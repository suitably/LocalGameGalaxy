// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider } from '@mui/material';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationProvider } from '../../components/feedback/NotificationProvider';
import { useUpdateNotice } from './useUpdateNotice';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { appTheme } from '../../lib/theme';
import { openWhatsNew } from '../../lib/whatsNew/openWhatsNew';
import type { Release, ReleaseItem } from '../../lib/whatsNew/releases';
import { WhatsNewSheet } from '../../components/whatsNew/WhatsNewSheet';

const i18n = { language: 'en' };
const t = (key: string, o?: Record<string, unknown>) =>
  [key, ...Object.values(o ?? {}).map(String)].join(' ');
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t, i18n, ready: true }),
}));

const { RELEASES, UNRELEASED } = vi.hoisted(() => {
  const item = (type: string, n: number) => ({ type, en: `**Lead ${n}:** en`, de: `de ${n}` });
  return {
    UNRELEASED: [] as ReleaseItem[],
    RELEASES: [
      { version: '1.7.0', date: '2026-12-28', items: [item('added', 1)] },
      { version: '1.6.0', date: '2026-12-24', items: [6, 5, 4, 3, 2].map((n) => item('added', n)) },
      { version: '1.5.0', date: '2026-12-21', items: [item('added', 7)] },
    ] as Release[],
  };
});
vi.mock('../../lib/whatsNew/releases.json', () => ({ default: RELEASES }));
vi.mock('../../lib/appVersion', () => ({ appVersion: () => '1.7.0 (ab12cd34)' }));
vi.mock('virtual:unreleased-changes', () => ({ default: UNRELEASED }));

const Hub = () => {
  useUpdateNotice();
  return null;
};
let root: Root;
let host: HTMLElement;
const text = () => document.body.textContent ?? '';
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith(label));
const click = (label: string) => act(async () => button(label)!.click());

/** The hub after an update from `last` to 1.7.0. */
const openHub = async (last: string) => {
  storage.setJson(STORAGE_KEYS.APP_LAST_VERSION, { version: last, since: null });
  await act(async () =>
    root.render(
      <ThemeProvider theme={appTheme}>
        <NotificationProvider>
          <Hub />
          <WhatsNewSheet />
        </NotificationProvider>
      </ThemeProvider>,
    ),
  );
  await act(async () => vi.dynamicImportSettled());
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  storage.clear();
  UNRELEASED.length = 0;
  i18n.language = 'en';
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("What's New (#1326)", () => {
  it('goes from the notice to every release since the last used one', async () => {
    await openHub('1.5.0');
    expect(text()).toContain('whats_new.updated 1.7');
    await click('whats_new.title');
    await act(async () => vi.dynamicImportSettled());
    const headings = () => [...document.querySelectorAll('h3')].map((h) => h.textContent);
    expect(headings()).toEqual(['whats_new.version 1.7', 'whats_new.version 1.6']);
    expect(text()).toContain('Dec 24, 2026');

    expect(document.querySelectorAll('li')).toHaveLength(4);
    await click('whats_new.more 2');
    expect(document.querySelectorAll('li')).toHaveLength(6);
    await click('whats_new.earlier');
    expect(headings()).toHaveLength(3);
    expect(button('whats_new.earlier')).toBeUndefined();
  });

  it('shows the lines in the language of the app', async () => {
    i18n.language = 'de';
    await openHub('1.6.0');
    await click('whats_new.title');
    await act(async () => vi.dynamicImportSettled());
    expect([...document.querySelectorAll('li')].map((l) => l.textContent)).toEqual(['de 1']);
  });

  it('starts with what the live site has on top of its release (#2503)', async () => {
    UNRELEASED.push(
      { type: 'fixed', en: 'Repaired.', de: 'Repariert.' },
      { type: 'added', en: '**Brand new:** now.', de: 'Ganz neu.' },
    );
    await openHub('1.7.0');
    expect(text()).not.toContain('whats_new.updated');
    await act(async () => openWhatsNew());
    await act(async () => vi.dynamicImportSettled());
    const sections = [...document.querySelectorAll('section')].map((s) => s.textContent);
    expect(sections).toEqual([
      'whats_new.since 1.7Brand new: now.Repaired.',
      expect.stringMatching(/^whats_new\.version 1\.7Dec 28, 2026/),
    ]);
  });

  it('says nothing when the version is the same', async () => {
    await openHub('1.7.0');
    expect(text()).not.toContain('whats_new.updated');
  });
});

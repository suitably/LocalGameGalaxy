/** A settings page says a title once: not the header's again, not the card's on its button (#2381). */
// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localeT } from '../../../lib/testing/localeT';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { AboutSettings } from './AboutSettings';
import { NotificationSettingsCategory } from './NotificationSettingsCategory';

const screen = vi.hoisted(() => ({ desktop: false, language: 'en' as 'en' | 'de' }));
vi.mock('../../../hooks/useBreakpoint', () => ({
  useIsPhone: () => !screen.desktop,
  useIsDesktop: () => screen.desktop,
}));
vi.mock('../../../hooks/usePWAInstall', () => ({
  usePWAInstall: () => ({ isStandalone: false, isInstallable: true, showIOSGuide: false }),
}));
vi.mock('../../../components/push/NotificationSettings', () => ({
  NotificationSettings: () => null,
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: localeT(screen.language), i18n: { language: screen.language } }),
}));

const show = mountForTests();
const en = localeT('en');
const headings = () =>
  [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => h.textContent);

beforeEach(() => {
  screen.desktop = false;
  screen.language = 'en';
});

describe('Notifications', () => {
  it('leaves the title to the header on a phone, the sentence stays', async () => {
    await show(<NotificationSettingsCategory />);
    expect(headings()).toEqual([]);
    expect(document.body.textContent).toContain(en('settings.notifications_desc'));
  });

  it('has its title beside the list, where the header says "Settings"', async () => {
    screen.desktop = true;
    await show(<NotificationSettingsCategory />);
    expect(headings()).toEqual([en('settings.notifications_title')]);
  });
});

describe('About', () => {
  it.each(['en', 'de'] as const)(
    'no button repeats the title of its card (%s)',
    async (language) => {
      screen.language = language;
      await show(<AboutSettings />);
      const cards = [...document.querySelectorAll('[id^="settings-section-"]')];
      expect(cards).toHaveLength(6);
      for (const card of cards) {
        const button = card.querySelector('button, a')?.textContent;
        expect(button).toBeTruthy();
        expect(button).not.toBe(card.querySelector('h2')?.textContent);
      }
    },
  );
});

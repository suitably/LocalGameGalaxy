/** Dialogs without a title bar still say what they are for (#1659). */
// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openDialogName } from '../../../lib/testing/dialogName';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { PhoneWelcomeDialog } from './PhoneWelcomeDialog';

vi.mock('../../../hooks/useBreakpoint', () => ({
  useIsPhone: () => true,
  useIsDesktop: () => false,
}));
vi.mock('../logic/clientWelcome', () => ({
  needsClientWelcome: () => true,
  markClientWelcomed: () => {},
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
beforeEach(() => {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { enumerateDevices: async () => [], getUserMedia: () => Promise.reject(new Error()) },
  });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

const show = mountForTests();

it('the welcome on a phone has a name', async () => {
  await show(<PhoneWelcomeDialog />);
  expect(openDialogName()).toBe('melodiq.welcome.title');
});

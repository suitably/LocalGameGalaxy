/** Dialogs without a title bar still say what they are for (#1659). */
// @vitest-environment happy-dom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { openDialogName, pressButton } from '../../lib/testing/dialogName';
import { mountForTests } from '../../lib/testing/mountForTests';
import { NotificationChoiceDialog } from './NotificationChoiceDialog';
import { NotificationSettingsButton } from './NotificationSettingsButton';

vi.mock('../../hooks/useBreakpoint', () => ({ useIsPhone: () => true, useIsDesktop: () => false }));
vi.mock('../../lib/push/notificationChannels', async (original) => ({
  ...(await original<typeof import('../../lib/push/notificationChannels')>()),
  shouldAskForChannel: () => true,
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();

it('the choice of notifications has a name', async () => {
  await show(<NotificationChoiceDialog />);
  expect(openDialogName()).toBe('settings.notify_open');
});

it('the notification settings have a name', async () => {
  await show(<NotificationSettingsButton />);
  await act(async () => pressButton('settings.notify_open'));
  expect(openDialogName()).toBe('settings.notify_open');
});

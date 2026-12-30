/** Settings → Notifications asks one question, and every control shows the stored answer (#2363). */
// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pressButton } from '../../lib/testing/dialogName';
import { mountForTests } from '../../lib/testing/mountForTests';
import { primaryButtons } from '../../lib/testing/primaryButtons';
import { getNotificationMethod, setNotificationMethod } from '../../lib/push/pushSettings';
import type { NotificationMethod } from '../../lib/push/pushTypes';
import { storage } from '../../lib/storage';
import { NotificationSettings } from './NotificationSettings';
import { PushNotificationBanner } from './PushNotificationBanner';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

// No push server behind these tests.
vi.mock('../../lib/push/siteWebPush', async (original) => ({
  ...(await original<typeof import('../../lib/push/siteWebPush')>()),
  ensureSiteWebPush: async () => null,
}));

const show = mountForTests();

/** The browser's permission and what its prompt answers. */
function stubPermission(permission: NotificationPermission, answer = permission) {
  const stub = { permission, requestPermission: vi.fn() };
  stub.requestPermission.mockImplementation(async () => (stub.permission = answer));
  vi.stubGlobal('Notification', stub);
  return stub;
}

beforeEach(() => storage.clear());
afterEach(() => vi.unstubAllGlobals());

const TITLES = {
  device: 'settings.notify_device_title',
  ntfy: 'settings.notify_ntfy_title',
  both: 'settings.notify_both_title',
};
type Choice = keyof typeof TITLES;

function option(choice: Choice): HTMLElement {
  const rows = [...document.querySelectorAll<HTMLElement>('[role="radio"]')];
  const row = rows.find((r) => r.textContent?.includes(TITLES[choice]));
  if (!row) throw new Error(`no option "${choice}"`);
  return row;
}
const pick = (choice: Choice) => act(async () => option(choice).click());
const chosen = () =>
  (Object.keys(TITLES) as Choice[]).filter(
    (c) => option(c).getAttribute('aria-checked') === 'true',
  );
const text = () => document.body.textContent ?? '';
const links = () => [...document.querySelectorAll('a')].map((a) => a.getAttribute('href'));

/** Types into the ntfy server field; Advanced must be open. */
async function typeServer(url: string) {
  const server = document.querySelector<HTMLInputElement>('input[placeholder="https://ntfy.sh"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(server, url);
    server.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('asks once: a single group of options and no drop-down', async () => {
  stubPermission('denied');
  await show(<NotificationSettings />);
  expect(document.querySelectorAll('[role="radiogroup"]')).toHaveLength(1);
  expect(document.querySelectorAll('[role="combobox"]')).toHaveLength(0);
  expect(chosen()).toEqual([]);
  expect(getNotificationMethod()).toBe('auto');
});

it('shows the stored value after each choice', async () => {
  stubPermission('granted');
  await show(<NotificationSettings />);
  expect(chosen()).toEqual(['device']);
  const steps: [Choice, NotificationMethod][] = [
    ['ntfy', 'ntfy'],
    ['both', 'both'],
    ['device', 'auto'],
  ];
  for (const [choice, stored] of steps) {
    await pick(choice);
    expect(getNotificationMethod()).toBe(stored);
    expect(chosen()).toEqual([choice]);
    expect(text().includes('settings.ntfy_topic_label')).toBe(choice !== 'device');
    expect(text().includes('settings.ntfy_test_btn')).toBe(choice !== 'device');
    expect(text().includes('guessart.pushEnabled')).toBe(choice !== 'ntfy');
  }
});

it.each<[NotificationMethod, Choice]>([
  ['webpush', 'device'],
  ['ntfy', 'ntfy'],
  ['both', 'both'],
])('opens with an earlier "%s" as the choice', async (method, choice) => {
  setNotificationMethod(method);
  stubPermission('denied');
  await show(<NotificationSettings />);
  expect(chosen()).toEqual([choice]);
  expect(getNotificationMethod()).toBe(method);
});

it('offers only ntfy where the browser blocks notifications', async () => {
  const { requestPermission } = stubPermission('denied');
  await show(<NotificationSettings />);
  await pick('device');
  await pick('both');
  expect(chosen()).toEqual([]);
  expect(requestPermission).not.toHaveBeenCalled();
  await pick('ntfy');
  expect(chosen()).toEqual(['ntfy']);
});

it('stores the device only once the browser allowed it', async () => {
  const { requestPermission } = stubPermission('default', 'denied');
  setNotificationMethod('ntfy');
  await show(<NotificationSettings />);
  expect(requestPermission).not.toHaveBeenCalled();
  await pick('device');
  expect(requestPermission).toHaveBeenCalledOnce();
  expect(getNotificationMethod()).toBe('ntfy');
  expect(chosen()).toEqual(['ntfy']);
  expect(text()).toContain('settings.notify_device_blocked');
});

it('keeps "both" when the browser allows it, and asks again for a missing permission', async () => {
  stubPermission('default', 'granted');
  setNotificationMethod('both');
  await show(<NotificationSettings />);
  expect(text()).toContain('settings.notify_permission_missing');
  await act(async () => pressButton('settings.notify_allow'));
  expect(getNotificationMethod()).toBe('both');
  expect(text()).not.toContain('settings.notify_permission_missing');
});

it('has one link to subscribe, on the ntfy server set under Advanced', async () => {
  stubPermission('denied');
  setNotificationMethod('ntfy');
  await show(<NotificationSettings />);
  expect(links().filter((href) => href?.startsWith('https://ntfy.sh/lgg-user-'))).toHaveLength(1);

  expect(text()).not.toContain('settings.ntfy_server_label');
  expect(text()).not.toContain('settings.relay_title');
  expect(text()).not.toContain('settings.relay_worker_guide_title');
  await act(async () => document.getElementById('settings-push-servers-header')?.click());
  expect(text()).toContain('settings.relay_title');
  expect(text()).toContain('settings.relay_worker_guide_title');

  await typeServer('https://ntfy.example.org');
  expect(links().some((href) => href?.startsWith('https://ntfy.example.org/lgg-user-'))).toBe(true);
});

it('has "Subscribe in ntfy" as its one main button, also with the servers open (#2380)', async () => {
  stubPermission('denied');
  setNotificationMethod('ntfy');
  await show(<NotificationSettings />);
  await act(async () => document.getElementById('settings-push-servers-header')?.click());
  expect(text()).toContain('settings.relay_1click_deploy');
  expect(primaryButtons()).toEqual(['settings.ntfy_subscribe_btn']);
});

it('drops the result of the ntfy test when the server changes', async () => {
  stubPermission('denied');
  setNotificationMethod('ntfy');
  vi.stubGlobal('fetch', async () => new Response('{}'));
  await show(<NotificationSettings />);
  await act(async () => pressButton('settings.ntfy_test_btn'));
  expect(text()).toContain('settings.ntfy_test_success');
  await act(async () => document.getElementById('settings-push-servers-header')?.click());
  await typeServer('https://ntfy.example.org');
  expect(text()).not.toContain('settings.ntfy_test_success');
});

it('the question in a game follows a choice made elsewhere', async () => {
  stubPermission('granted');
  await show(
    <>
      <NotificationSettings />
      <div id="game">
        <PushNotificationBanner />
      </div>
    </>,
  );
  const game = () => document.getElementById('game')!;
  expect(game().textContent).toContain('guessart.pushEnabled');
  await pick('ntfy');
  expect(game().textContent).not.toContain('guessart.pushEnabled');
  const inGame = [...game().querySelectorAll('[role="radio"][aria-checked="true"]')];
  expect(inGame.map((r) => r.textContent)).toEqual([expect.stringContaining(TITLES.ntfy)]);
});

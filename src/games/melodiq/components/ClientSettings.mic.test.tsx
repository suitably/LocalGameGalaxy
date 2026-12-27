/** The singer settings ask for the microphone after a tap, and once (#2201). */
// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeMicrophone } from '../../../lib/testing/fakeMicrophone';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { ClientSettings } from './ClientSettings';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

let mic: ReturnType<typeof fakeMicrophone>;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  mic.restore();
  vi.restoreAllMocks();
});

const show = mountForTests();
const text = () => document.body.textContent;
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label);
const allow = () => act(async () => button('settings.audio.allow')!.click());
const METER = 'melodiq.settings_panel.live_test';
const microphones = async () => {
  const select = document.querySelector('[role="combobox"]')!;
  await act(async () =>
    select.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })),
  );
  return [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent);
};

it.each(['prompt', 'unsupported'] as const)(
  'says why and waits for a tap while the permission is open (%s)',
  async (state) => {
    mic = fakeMicrophone(state);
    await show(<ClientSettings />);
    expect(mic.getUserMedia).not.toHaveBeenCalled();
    expect(text()).toContain('settings.audio.ask');
    expect(text()).not.toContain(METER);

    await allow();
    expect(mic.getUserMedia).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain('settings.audio.ask');
    expect(text()).toContain(METER);
    expect(await microphones()).toContain('USB mic');
  },
);

it('loads names and meter at once, with one request, when the permission was given', async () => {
  mic = fakeMicrophone('granted');
  await show(<ClientSettings />);
  expect(mic.getUserMedia).toHaveBeenCalledTimes(1);
  expect(await microphones()).toContain('USB mic');
});

it('says once that the microphone is refused', async () => {
  mic = fakeMicrophone('denied');
  await show(<ClientSettings />);
  expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(text()).toContain('melodiq.mic_failed.denied');
  expect(text()).not.toContain('melodiq.mic_permission_denied');
});

it('goes on when the permission is given elsewhere on the page', async () => {
  mic = fakeMicrophone('prompt');
  await show(<ClientSettings />);
  await act(async () => mic.changePermission('granted'));
  expect(mic.getUserMedia).toHaveBeenCalledTimes(1);
  expect(text()).toContain(METER);
});

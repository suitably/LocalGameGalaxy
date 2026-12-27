/** Fields and sliders of the settings have a name (#1658). */
// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountForTests } from '../../lib/testing/mountForTests';
import { AudioInputSettings } from './index';

vi.mock('./audioInputs', async (original) => ({
  ...(await original<typeof import('./audioInputs')>()),
  requestAudioInputs: async () => ({ devices: [{ deviceId: 'm1', label: 'USB mic' }] }),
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
const field = (name: string) => document.querySelector<HTMLElement>(`[aria-label="${name}"]`);

it('new name of a microphone, with the device', async () => {
  await show(<AudioInputSettings />);
  await act(async () => field('settings.audio.rename_device')?.click());
  expect(field('settings.audio.rename_device: USB mic')).toBe(document.activeElement);
});

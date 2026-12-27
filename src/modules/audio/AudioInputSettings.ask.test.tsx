/** Settings → Audio asks for the microphone after a tap (#2201). */
// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeMicrophone } from '../../lib/testing/fakeMicrophone';
import { mountForTests } from '../../lib/testing/mountForTests';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { AudioInputSettings } from './index';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

let mic: ReturnType<typeof fakeMicrophone>;
afterEach(() => mic.restore());

const show = mountForTests();
const text = () => document.body.textContent;
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label);

it('waits for the tap, then lists the microphones', async () => {
  // Switched off by hand: no level meter opens a microphone of its own
  storage.setJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, []);
  mic = fakeMicrophone('prompt');
  await show(<AudioInputSettings />);
  expect(mic.getUserMedia).not.toHaveBeenCalled();
  expect(button('settings.audio.refresh')).toBeUndefined();

  await act(async () => button('settings.audio.allow')!.click());
  expect(mic.getUserMedia).toHaveBeenCalledTimes(1);
  expect(text()).toContain('USB mic');
  expect(button('settings.audio.refresh')).toBeDefined();
});

it('lists the microphones at once when the permission was given', async () => {
  storage.setJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, []);
  mic = fakeMicrophone('granted');
  await show(<AudioInputSettings />);
  expect(text()).toContain('USB mic');
});

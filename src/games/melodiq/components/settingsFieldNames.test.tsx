/** Fields and sliders of the settings have a name (#1658). */
// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { SettingsProvider } from '../hooks/SettingsContext';
import { AudioSettingsSection } from './AudioSettingsSection';
import { ClientSettings } from './ClientSettings';
import { CustomLayoutsEditor } from './CustomLayoutsEditor';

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

it('singer colour', async () => {
  await show(<ClientSettings />);
  expect(field('melodiq.color')?.matches('input')).toBe(true);
});

it('layout per player count', async () => {
  await show(<CustomLayoutsEditor layouts={{ 3: '2.1' }} onChange={() => {}} />);
  expect(field('3 melodiq.settings_panel.players')?.matches('input')).toBe(true);
});

it('microphone latency with its unit', async () => {
  await show(
    <SettingsProvider>
      <AudioSettingsSection settings={{ micLatency: 40 } as never} onUpdateSetting={() => {}} />
    </SettingsProvider>,
  );
  const slider = field('melodiq.settings_panel.mic_latency');
  expect(slider?.getAttribute('aria-valuetext')).toBe('40 ms');
});

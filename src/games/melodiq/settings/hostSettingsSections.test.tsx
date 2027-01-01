/** The host's settings are grouped under headings, the most used group first (#2365). */
// @vitest-environment happy-dom
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { GameSettingsSections } from '../../../components/settings/GameSettingsSections';
import { isHelperActive } from '../../../lib/companion/companionSettings';
import {
  concernsServerConnection,
  onCompanionSettingsChanged,
} from '../../../lib/companion/companionSettingsEvents';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { definition } from '../definition';
import { SettingsProvider } from '../hooks/SettingsContext';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();
const sections = definition.settings!.sections;
const card = (id: string) => document.getElementById(`settings-section-${id}`);

/** The texts in a card, one entry per text node. */
const texts = (id: string) => {
  const all: string[] = [];
  const walker = document.createTreeWalker(card(id)!, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) all.push(walker.currentNode.textContent ?? '');
  return all;
};

/** Settings of each group, by the key of their label. */
const GROUPS = {
  sound: ['audio_playback_mode', 'song_volume', 'vocals_volume', 'master_volume', 'mic_latency'],
  lyrics: [
    'lyrics_scale',
    'lyrics_zoom',
    'lyrics_lines',
    'lyrics_rows',
    'lyrics_min_size',
    'lyrics_position',
  ],
  screen: ['hide_video', 'fallback_background_url', 'show_pitch', 'show_scoreboard_qr'],
  scoring: ['golden_multiplier', 'autoplay_no_singers', 'autoplay_singers'],
  songlist: ['default_view', 'card_size'],
  advanced: ['custom_layouts', 'dev_options', 'show_debug', 'show_dev_slider', 'show_video_errors'],
};

beforeEach(async () => {
  await Promise.all([import('./MelodiqHostSections'), import('./MelodiqProfilesSection')]);
  await show(
    <MemoryRouter>
      <SettingsProvider>
        <GameSettingsSections sections={sections} audience="host" />
      </SettingsProvider>
    </MemoryRouter>,
  );
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(document.querySelector('[role="progressbar"]')).toBeNull();
  }, 20_000);
}, 30_000);

it('has one heading per group, the sound first', () => {
  const headings = [...document.querySelectorAll('h2')].map((h) => h.textContent);
  expect(headings).toEqual([
    'melodiq.settings_panel.sections.sound',
    'settings.sections.profiles',
    'melodiq.settings_panel.sections.lyrics',
    'melodiq.settings_panel.sections.screen',
    'melodiq.settings_panel.sections.scoring',
    'melodiq.settings_panel.sections.songlist',
    'melodiq.settings_panel.advanced',
  ]);
});

it.each(Object.entries(GROUPS))('shows the settings of "%s" in its card only', (id, keys) => {
  for (const key of keys) {
    const label = new RegExp(`^melodiq\\.settings_panel\\.${key}(?![a-z_])`);
    const cards = Object.keys(GROUPS).filter((c) => texts(c).some((text) => label.test(text)));
    expect(cards, key).toEqual([id]);
  }
});

it('says what is in "Advanced" and keeps its parts closed', () => {
  expect(card('advanced')?.textContent).toContain('settings_panel.advanced_desc');
  const summaries = [...document.querySelectorAll<HTMLElement>('button[aria-expanded]')];
  expect(summaries.map((s) => [s.textContent, s.getAttribute('aria-expanded')])).toEqual([
    ['melodiq.settings_panel.custom_layouts', 'false'],
    ['melodiq.settings_panel.dev_options', 'false'],
  ]);
});

it('resets the game settings and leaves the companion server alone (#2599)', async () => {
  const press = async (root: Element) => {
    const button = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'settings.reset.button' || b.textContent === 'common.confirm',
    );
    await act(async () => button!.click());
  };
  storage.set(STORAGE_KEYS.MELODIQ_SONG_VOLUME, '0.2');
  const changed = vi.fn();
  const stop = onCompanionSettingsChanged(changed);

  await press(card('advanced')!);
  await press(document.querySelector('[role="dialog"]')!);
  stop();

  expect(storage.get(STORAGE_KEYS.MELODIQ_SONG_VOLUME)).toBe('0.7');
  expect(isHelperActive()).toBe(true);
  expect(storage.get(STORAGE_KEYS.HELPER_ACTIVE)).toBe('');
  expect(storage.get(STORAGE_KEYS.HELPER_URL)).toBe('');
  // the TV gets the settings from this event (`useTVMode`); the song library need not load again
  expect(changed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ songVolume: 0.7 }));
  expect(concernsServerConnection(changed.mock.calls[0][0])).toBe(false);
});

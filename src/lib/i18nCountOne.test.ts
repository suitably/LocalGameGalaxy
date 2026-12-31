import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import de from '../../public/locales/de/translation.json';
import en from '../../public/locales/en/translation.json';

/**
 * A count of one gets its singular (#2442). Runs a real i18next: `localeT` knows no plural forms.
 */

const i18n = createInstance();
beforeAll(() =>
  i18n.init({
    lng: 'en',
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const PARAMS = { min: 2, max: 4, round: 1, name: 'Anna', hosts: 'a.example (1)', inst: 'Piano' };

/** Key, then English for 1 and 2, then German for 1 and 2. */
const TEXTS: [string, string, string, string, string][] = [
  [
    'guessart.roundStats',
    'Solved round 1 in 1 attempt!',
    'Solved round 1 in 2 attempts!',
    'Runde 1 mit 1 Versuch gelöst!',
    'Runde 1 mit 2 Versuchen gelöst!',
  ],
  ['guessart.attemptsCount', '1 attempt', '2 attempts', '1 Versuch', '2 Versuche'],
  ['games.tabletop.cardCount', '1 card', '2 cards', '1 Karte', '2 Karten'],
  ['games.tabletop.scripted.skat.tricks', '1 trick', '2 tricks', '1 Stich', '2 Stiche'],
  [
    'games.tabletop.scripted.arschloch.give',
    'Give 1 card',
    'Give 2 cards',
    '1 Karte abgeben',
    '2 Karten abgeben',
  ],
  [
    'games.tabletop.scripted.arschloch.gives',
    'Anna gives back 1 card',
    'Anna gives back 2 cards',
    'Anna gibt 1 Karte zurück',
    'Anna gibt 2 Karten zurück',
  ],
  [
    'games.tabletop.scripted.golf.flipStart',
    'Anna flips 1 card',
    'Anna flips 2 cards',
    'Anna deckt 1 Karte auf',
    'Anna deckt 2 Karten auf',
  ],
  [
    'games.tabletop.import_report.title',
    'Import report: 1 object',
    'Import report: 2 objects',
    'Importbericht: 1 Objekt',
    'Importbericht: 2 Objekte',
  ],
  [
    'games.tabletop.import_report.assets_dead',
    '1 image unavailable (host): a.example (1)',
    '2 images unavailable (host): a.example (1)',
    '1 Bild nicht erreichbar (Host): a.example (1)',
    '2 Bilder nicht erreichbar (Host): a.example (1)',
  ],
  [
    'games.tabletop.editor.deck_create',
    'Create deck (1 card)',
    'Create deck (2 cards)',
    'Stapel erstellen (1 Karte)',
    'Stapel erstellen (2 Karten)',
  ],
  ['games.melodiq_notes.stage.song_bars', '1 bar', '2 bars', '1 Takt', '2 Takte'],
  ['games.melodiq_notes.stage.song_tracks', '1 track', '2 tracks', '1 Spur', '2 Spuren'],
  [
    'games.melodiq_notes.stage.detected',
    '1 note · detected as Piano',
    '2 notes · detected as Piano',
    '1 Note · erkannt als Piano',
    '2 Noten · erkannt als Piano',
  ],
  [
    'games.melodiq_notes.stage.replace_done',
    'Recording replaced; 1 score aligned again.',
    'Recording replaced; 2 scores aligned again.',
    'Aufnahme ersetzt; 1 Notenblatt neu ausgerichtet.',
    'Aufnahme ersetzt; 2 Notenblätter neu ausgerichtet.',
  ],
  [
    'games.melodiq_notes.stage.rescan_songs',
    '1 song found.',
    '2 songs found.',
    '1 Song gefunden.',
    '2 Songs gefunden.',
  ],
  [
    'games.melodiq_notes.stage.rescan_moved',
    '1 Notes piece moved.',
    '2 Notes pieces moved.',
    '1 Notes-Stück verschoben.',
    '2 Notes-Stücke verschoben.',
  ],
  [
    'games.melodiq_notes.latency.tap_running',
    'Tap along… 1 tap',
    'Tap along… 2 taps',
    'Mitklopfen … 1 Anschlag',
    'Mitklopfen … 2 Anschläge',
  ],
  [
    'games.kniffel.cell_worth',
    '1 point possible',
    '2 points possible',
    '1 Punkt möglich',
    '2 Punkte möglich',
  ],
  [
    'party.custom_game_info',
    '2-4 players • 1 card',
    '2-4 players • 2 cards',
    '2-4 Spieler • 1 Karte',
    '2-4 Spieler • 2 Karten',
  ],
  [
    'settings.companion_tabletop_status_games',
    '1 game available',
    '2 games available',
    '1 Spiel verfügbar',
    '2 Spiele verfügbar',
  ],
];

describe('texts with a count', () => {
  it.each(TEXTS)('%s has a singular and a plural', (key, en1, en2, de1, de2) => {
    const text = (lng: string, count: number) => i18n.t(key, { ...PARAMS, lng, count });
    expect([text('en', 1), text('en', 2)]).toEqual([en1, en2]);
    expect([text('de', 1), text('de', 2)]).toEqual([de1, de2]);
  });
});

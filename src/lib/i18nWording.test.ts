import { describe, expect, it } from 'vitest';
import de from '../../public/locales/de/translation.json';
import en from '../../public/locales/en/translation.json';
import hostAppGerman from '../../linux/po/de.po?raw';

/**
 * One thing has one name (#2379). The word list is in docs/tech/i18n-strategy.md §7.
 */

const texts = (node: unknown, path = ''): [string, string][] =>
  typeof node === 'string'
    ? [[path, node]]
    : Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
        texts(value, path ? `${path}.${key}` : key),
      );

const german = new Map(texts(de));
const english = texts(en);

/** German words that lost against another one, with the word to use instead. */
const RETIRED_GERMAN: [RegExp, string][] = [
  [/\bLied/, 'Song, Songtext'],
  [/historie/i, 'Verlauf'],
  [/\bGame Over\b|\bSpiel beendet\b/i, 'Spiel vorbei'],
  [/\bJetzt nicht\b/, 'Nicht jetzt'],
  [/\bneustarten\b/i, 'neu starten'],
  [/\bRemote\b|\bAsync|Fernspieler/i, 'eigenes Handy, anderes Gerät'],
  [/\bist\/sind\b|\bsind\/ist\b/, 'the plural forms _one and _other'],
  [/\p{L}\((n|e|en|er|s)\)/u, 'the plural forms _one and _other'],
  [/^(So funktioniert es|Spielanleitung)$/, 'So wird gespielt'],
  [/Gastgeber/, 'Host'],
];

/** Texts that mean something else with a retired word: here a real host at home. */
const OTHER_MEANING = new Set(['games.werewolf.role_descriptions.DORFMATRATZE']);

/** The line under a game's name, in the hub and in the party room. */
const GAME_LINE = /^(games\.\w+\.description|party\.\w+_desc)$/;

/**
 * Short English texts with more than one German text. Most need them: another meaning ("Draw"),
 * another form, the word of that game. The rest was there when the list was written. Before
 * adding a line, use the German text that exists; drop a line when its texts become one.
 */
const SEVERAL_GERMAN_TEXTS: Record<string, string[]> = {
  Accuracy: ['Genau', 'Genauigkeit'],
  'Add directory': ['Ordner hinzufügen', 'Verzeichnis hinzufügen'],
  'Back to overview': ['Zur Übersicht', 'Zurück zur Übersicht'],
  Clear: ['Leeren', 'Löschen'],
  Continue: ['Fortsetzen', 'Weiter'],
  Custom: ['Benutzerdefiniert', 'Eigener'],
  Discard: ['Ablagestapel', 'Ablegen', 'Verwerfen'],
  Draw: ['Los ziehen', 'Unentschieden', 'Zeichnen', 'Ziehen'],
  Drawing: ['Zeichnen', 'Zeichnung'],
  English: ['Englisch', 'English'],
  'Five of a kind': ['Fünferpasch', 'Fünfling (5 gleiche)'],
  'Game over!': ['Schade!', 'Spiel vorbei!'],
  'Got it': ['Gemerkt', 'Verstanden'],
  Hide: ['Ausblenden', 'Verbergen'],
  Keyboard: ['Keyboard', 'Tastatur'],
  'Loading game…': ['Spiel wird geladen …', 'Wird geladen …'],
  Miss: ['Daneben', 'Vorbei'],
  None: ['Keine', 'Keins'],
  Pass: ['Passe', 'Passen', 'Schieben'],
  Perform: ['Auftritt', 'Vorspielen'],
  Pink: ['Pink', 'Rosa'],
  Play: ['Abspielen', 'Spielen'],
  'Play now': ['Jetzt abspielen', 'Jetzt spielen'],
  Players: ['Mitspieler', 'Spieler'],
  Round: ['Runde', 'Wurf'],
  Score: ['Punkte', 'Punktestand'],
  Show: ['Anzeigen', 'Zeigen'],
  Skip: ['Auslassen', 'Überspringen'],
  Sort: ['Sortieren', 'Sortierung'],
  Speed: ['Geschwindigkeit', 'Tempo'],
  Stop: ['Beenden', 'Stoppen'],
  Streak: ['Serie', 'Streak'],
  'Table settings': ['Spieltisch-Einstellungen', 'Tisch-Einstellungen'],
  Take: ['Aufnehmen', 'Nehmen'],
  'Time is up': ['Die Zeit ist um', 'Zeit ist um'],
  // The bar of a song editor, and the years of TuneTrace
  Timeline: ['Zeitleiste', 'Zeitstrahl'],
  Timing: ['Timing', 'Zeitpunkt'],
  Y: ['Ge', 'Y'],
};

const LONGEST_SHORT_TEXT = 25;

const severalGermanTexts = () => {
  const byEnglish = new Map<string, Set<string>>();
  for (const [key, text] of english) {
    if (text.length > LONGEST_SHORT_TEXT) continue;
    byEnglish.set(text, (byEnglish.get(text) ?? new Set()).add(german.get(key) ?? ''));
  }
  return Object.fromEntries(
    [...byEnglish]
      .filter(([, translations]) => translations.size > 1)
      .map(([text, translations]) => [text, [...translations].sort()]),
  );
};

describe('wording of the locale files', () => {
  it.each(RETIRED_GERMAN)('no German text matches %s (use: %s)', (retired) => {
    expect(
      [...german].filter(([key, text]) => retired.test(text) && !OTHER_MEANING.has(key)),
    ).toEqual([]);
  });

  it('describes a game by what the players do, not by technology or a chain of arrows', () => {
    const lines = [...english, ...german].filter(([key]) => GAME_LINE.test(key));
    expect(lines.length).toBeGreaterThan(40);
    expect(lines.filter(([, text]) => /[➔→]|pass-and-play|\bpeer|\bmodular/i.test(text))).toEqual(
      [],
    );
  });

  it('calls the button for another attempt "Try again", not "Retry"', () => {
    expect(english.filter(([, text]) => text === 'Retry')).toEqual([]);
  });

  it('has plural forms instead of "card(s)" (#2442)', () => {
    expect(english.filter(([, text]) => /[a-z]\(e?s\)/i.test(text))).toEqual([]);
  });

  it('says "their own phone" or "another device", not "remote" (#2448)', () => {
    const technical = english.filter(([, text]) => /\bremote\b|\basync/i.test(text));
    expect(technical).toEqual([['melodiq.remote', 'Remote']]); // the remote control of the TV
  });

  it('calls the app Nexumia, not by the name of its repository (#2451)', () => {
    const repository = /local\s?game\s?galaxy/i;
    expect([...german, ...english].filter(([, text]) => repository.test(text))).toEqual([]);
  });

  it.each(['server.setup.guides.party_games.pair', 'server.setup.autodetect.status_unpaired'])(
    '%s names the button of the Linux host app as it is written there (#2439)',
    (key) => {
      const button = 'Open Game';
      const translated = new RegExp(`^msgid "${button}"\\nmsgstr "(.+)"$`, 'm').exec(hostAppGerman);
      expect(translated).not.toBeNull();
      expect(new Map(english).get(key)).toContain(`“${button}”`);
      expect(german.get(key)).toContain(`„${translated?.[1]}“`);
    },
  );

  it('gives a short English text one German text, except those listed', () => {
    expect(severalGermanTexts()).toEqual(SEVERAL_GERMAN_TEXTS);
  });
});

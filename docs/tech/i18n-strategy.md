---
type: Reference
title: 'i18n strategy (de/en)'
description: 'How translations are loaded (i18next HTTP backend), the one place where a string must be added (public/locales), the top-level namespaces, interpolation/plural conventions, the word list (one thing, one name), and the parity gate in the hygiene check.'
tags: [i18n, localization, react-i18next, translation]
status: stable
generated:
  at: 2026-10-18T15:00:00+02:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-31T00:00:00Z
  method: 'read src/lib/i18n.ts, public/locales/*/translation.json top-level keys, scripts/check-repo-hygiene.mjs (parity and addResourceBundle checks); grep for addResourceBundle in src finds nothing'
sources:
  - 'src/lib/i18n.ts'
  - 'src/components/Layout/TextsGate.tsx'
  - 'public/locales/'
  - 'scripts/check-repo-hygiene.mjs'
  - 'src/lib/i18nWording.test.ts'
  - 'merged from: previous version of 2026-09-27'
---

# i18n Strategy & Translation Namespace Architecture

> [!IMPORTANT]
> All user-facing strings MUST be localized. Never hardcode text in components. Always add keys to **both** `en/translation.json` and `de/translation.json` simultaneously.

---

## 1. Technology Stack

| Component         | Library                       |
| ----------------- | ----------------------------- |
| Core i18n engine  | `i18next` v25                 |
| React integration | `react-i18next` v16           |
| Backend loader    | `i18next-http-backend` v4     |
| Supported locales | `en` (English), `de` (German) |

---

## 2. Initialization (`src/lib/i18n.ts`)

- Initial language: `storage.get(STORAGE_KEYS.LANGUAGE)` (`lgg_language`), then the legacy key `language`, then `navigator.language`; whatever it is, `de*` → `de`, else `en`. Changes are written back to both keys.
- `i18next-http-backend` loads `/locales/{{lng}}/{{ns}}.json`; default namespace `translation`, `useSuspense: false`.
- **The app is drawn only once the texts of the current language are here** (#2206): `TextsGate` (`src/components/Layout/TextsGate.tsx`, around everything in `main.tsx` that calls `t()`) waits for `loadTexts()` and shows the lock-up with a spinner until then (nothing in the first 0.4 s). Nothing that wraps the gate may use `t()`.
- **They cannot be loaded:** three automatic retries (0.35, 0.7 and 1.4 s apart), then a message in both languages with "Try again"; the browser's `online` event tries again too. A request that gets no answer at all stays on the spinner until the browser gives up.
- **The other language** is requested 10 s after the first, or at once when somebody switches to it, so it does not compete with the first screen for bandwidth. From then on each language is the fallback of the other: a switch to one that cannot be loaded leaves the old texts, not keys.

## 3. One place where strings live

Every string, of the app shell and of every game, is in `public/locales/{en,de}/translation.json`, loaded by the HTTP backend at start-up. Two exceptions: the start message of `TextsGate`, needed exactly when that file is missing, and the What's New texts per release, which come in both languages from `src/lib/whatsNew/releases.json`, which the release script writes, and from the fragments in `changelog.d/` for what is not released yet ([ci-cd-pipelines §2.6](../workflows/ci-cd-pipelines.md#26-changelog-release-pr--tag-changelog-releaseyml)). There are no per-game bundles (`addResourceBundle`); `npm run check:hygiene` fails when one is added. Decision and reasons: [ADR-0011 item 8](../adr/0011-one-game-catalogue.md#decision).

## 4. Namespaces in `translation.json`

Top-level keys (identical in `en` and `de`): `app`, `background_player`, `common`, `connection`, `drawpot`, `games`, `gartic`, `github`, `guessart`, `hub`, `latencyCalibrator`, `lobby`, `melodiq`, `notifications`, `party`, `playingCards`, `secondScreen`, `server`, `settings`, `signaling`, `storyteller`, `stun`, `sudoku`, `turn`, `tvApp`, `whats_new`, `wordle`. Most games keep their strings under `games.<id>`; Melodiq uses the top-level `melodiq`. Game titles/descriptions for the hub are under `games.<id>.title` / `.description` (the keys referenced by `gameRegistry.tsx`).

### Example

```tsx
import { useTranslation } from 'react-i18next';

function MyComponent() {
  const { t } = useTranslation();
  return <h1>{t('games.werewolf.title')}</h1>;
}
```

### Parity gate

`npm run check:hygiene` (pre-commit and CI) flattens both `public/locales` files and fails on any key missing in either language (no baseline).

## 5. Adding new translation keys

1. Add the key to **both** `public/locales/en/translation.json` and `public/locales/de/translation.json`, next to the strings of the surrounding component.
2. Use it via `t('namespace.key')`. Do not pass a default string as second argument: the entries in both locale files are the only source of text. Tests that need real strings use `localeT` from `src/lib/testing/localeT.ts`.
3. Run `npm run check:hygiene` for the parity check.

Ellipsis: write the single character `…`, never three dots. German sets a space before it when a whole word is left out (`Verbinde …`), English does not (`Connecting…`). A fragment that is cut off keeps what belongs to it (`Gerät …{{id}}`).

Errors of the companion server: the server writes English only, so a screen never shows `Error.message` of a failed request. `companionErrorText(t, error, fallback?)` (`src/lib/companion/companionErrorText.ts`) gives the sentence in the app language, with the server's reason in brackets; errors that are not requests keep their message unless a fallback is given. A song's file is read with `fetchCompanionFile` (server path) or `fetchFileAt` (full address, also an object URL; both `src/lib/companion/songScoresApi.ts`), which check the status; a bare `fetch` would hand the refusal's text to the decoder. The free table goes through `tabletopErrorText`, which also knows its own error codes. A server that takes the connection but stays silent ends in the same "not reachable" sentence ([architecture §3.6](architecture.md#36-companion-server)).

Errors of GitHub: every failed call of `src/lib/github.ts` returns a code (`no_token`, `denied`, `not_found`, `offline`, `failed`) with GitHub's English text as `error`; `githubErrorText(t, failure)` (`src/lib/githubErrorText.ts`) gives the sentence, with that text in brackets where it adds something. Used by the key test in the settings, by GuessArt's catalogue publishing (#2443) and, through `forkFailureOf` of `src/lib/githubForkPr.ts`, by everything TuneTrace submits (corrected songs, added cards, all changes of a deck). These have one more sentence of their own, `games.tunetrace.report.outdated`, for an open pull request that cannot be brought up to date (`OutdatedPullRequestError`).

Errors of a GuessArt turn: `engine.ts`, `repository.ts` and `transitions.ts` throw `TurnError` with a code (`game_gone`, `turn_over`); `turnErrorText(t, error)` (`src/games/guessart/logic/turnError.ts`) gives the sentence, and everything without a code reads as not saved (#2458). After `turn_over` `useGuessArtGame` loads the stored state; the sentence is then a toast, because the screen it belongs to is replaced. The shared `DrawingCanvas` never shows an error's message: its game passes `submitErrorText`, without it the player reads that the drawing was not saved.

New game: `scripts/scaffold-game.mjs` adds `games.<id>.title` / `.description` and the first UI strings to both files.

## 6. Interpolation and Pluralization

Variables are injected using double-brace syntax:

```tsx
// Key: "pass_device_instruction": "Pass device to {{name}}"
t('games.werewolf.pass_device_instruction', { name: player.name });
```

Plural forms use the `_one` / `_other` suffix convention supported by i18next:

```json
"player_count_one": "{{count}} Player",
"player_count_other": "{{count}} Players"
```

i18next picks the form by the option `count` only, so the number goes in under that name, as a number: with a string or without `count` the screen shows the raw key. A text with two counts becomes two keys, joined in the component ("1 bar · 2 tracks": `song_bars`, `song_tracks`). "card(s)" and "Karte(n)" are no plural forms; `src/lib/i18nWording.test.ts` fails on them (#2442). Test plurals with a real i18next instance (`src/lib/i18nCountOne.test.ts`): `localeT` does not resolve them.

Several names in one sentence: pass them as an array and write `{{names, list}}`; i18next joins them with `Intl.ListFormat` in the language of the text ("Anna und Ben", "Anna and Ben"). Pass `count` as well when the verb changes, never both forms ("ist/sind", #2446):

```tsx
// Key: "died_night_other": "{{names, list}} sind heute Nacht gestorben."
t('games.werewolf.narrator.died_night', { names, count: names.length });
```

Numbers in a text: pass them already written with `toLocaleString(i18n.language, …)`; `toFixed` always writes a decimal point, German needs a comma (#1559, #2444):

```tsx
const oneDecimal = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
t('latencyCalibrator.threshold', { percent: percent.toLocaleString(i18n.language, oneDecimal) });
```

A pure function in `logic/` takes the language as a parameter (`markCheckText`). Lists of names are sorted with `localeCompare` or a collator, never with a bare `.sort()`.

## 7. Word list: one thing, one name

The same thing has the same name on every screen (#2379), also in the Linux host app (`linux/po/de.po`, #2408). New texts take these words:

| Thing                                                            | English                           | German                              | Not                                                |
| ---------------------------------------------------------------- | --------------------------------- | ----------------------------------- | -------------------------------------------------- |
| The app                                                          | Nexumia                           | Nexumia                             | LocalGameGalaxy (the repository)                   |
| A piece of music, its words                                      | song, lyrics                      | Song (der), Songtext                | Lied, Liedtext                                     |
| Title of the rules (`common.how_to_play`)                        | How to play                       | So wird gespielt                    | So funktioniert es, Spielanleitung                 |
| End of a game                                                    | Game over                         | Spiel vorbei                        | Spiel beendet, Game Over                           |
| What was played before                                           | History                           | Verlauf, Rundenverlauf, Songverlauf | Historie                                           |
| Go on after a pause                                              | Resume                            | Weiter                              | Weiterspielen                                      |
| Go on with a saved or running game                               | Continue                          | Fortsetzen                          | Weiterspielen                                      |
| Go back into a song that was left                                | Resume song                       | Song fortsetzen                     | Fortsetzen (_Weiter_ next to it leaves the scores) |
| Turn a question down for this time                               | Not now                           | Nicht jetzt                         | Jetzt nicht                                        |
| What is playing                                                  | Now playing                       | Läuft gerade                        | Wird abgespielt                                    |
| Start again                                                      | Restart                           | neu starten (two words)             | neustarten                                         |
| Button for another attempt                                       | Try again                         | Erneut versuchen                    | Retry                                              |
| Hand a turn to the player's own phone (`common.playsOnOwnPhone`) | {{name}} plays on their own phone | {{name}} spielt am eigenen Handy    | Mark as remote, Als Remote markieren               |
| Play that turn here (`common.playHereAs`)                        | Play here as {{name}}             | Hier als {{name}} spielen           | Play locally, lokal spielen                        |
| Where that player plays (`common.remotePlayer`)                  | Another device                    | Anderes Gerät                       | Remote device, Remote Gerät, Fernspieler           |
| Who runs the room, or their device                               | Host                              | Host (der)                          | Gastgeber                                          |

`src/lib/i18nWording.test.ts` fails on most of the words of the last column, and when a short English text (up to 25 characters) gets a German text that differs from the one it already has. Where the difference is right (_Draw_ is "Ziehen", "Zeichnen" or "Unentschieden"), add the German text to the list in that test. _Gastgeber_ stays where it means somebody's real host at home (a role text in Werewolf).

The line under a game's name (hub, party room) says what the players do, in words for a group choosing a game: no technology, no list of features, no chain of arrows (#2449). The same test checks the words found so far.

For the Linux host app, `linux/tests/test_i18n.py` fails on _Lied_ only.

A text that names a button of the Linux host app quotes it as that app shows it, in German the text of `linux/po/de.po` ("Spiel öffnen", not "Open Game"). `src/lib/i18nWording.test.ts` compares the two setup texts that do so with that file, so renaming the button there means changing them too (#2439).

## 8. Glossary: hosts

Maintainer decision (2026-12-31): every install of the server program is a **host**. The host apps (Party Games on a Linux phone, Nexumia Host on a computer, the Android app) and the bare package or container are all hosts. "Server" is not a separate product in user-facing text.

| Term           | Meaning                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Host           | An install that others connect to. The device that runs the session being played is the host of that session (the room role).                          |
| Capability     | Something a host can do: a song library, AI tools, being always on. Not every host has every one (the Android app hosts party rooms only).             |
| AI tools       | Vocal separation and AI lyrics sync (German: "KI-Werkzeuge").                                                                                          |
| Guest          | A browser in a room.                                                                                                                                   |
| Paired host    | Another host of the same owner, remembered after both compared a check code; it connects again without a code ([server-security](server-security.md)). |
| One-time share | A host's library opened with a code for one other host, read-only and for two hours, without remembering it.                                           |

"Server" stays as the internal name: the folder `server/`, the `nexumia-server-*` archives and Docker image, routes, environment variables and code. In user-facing text it stays only where the text is about the program itself in a technical place (the server log, an error that quotes the program) or a third party's server (ntfy, push, STUN/TURN, connection servers, the Nexumia cloud service).

---
type: Howto
title: 'Owner checks — what only the maintainer can do'
description: 'Short checklists for closed issues whose last steps need a real device or TV, an account, a secret or an upstream release; agents did everything else and never ran these checks.'
tags: [owner, manual-checks, devices, upstream, backlog]
status: stable
generated:
  at: 2026-11-22T12:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-11-22T00:00:00Z
  method: 'Collected while closing the open issues on 2026-11-22; each entry names the issue and what was done without the device, account or upstream project'
sources:
  - 'https://github.com/suitably/LocalGameGalaxy/issues'
---

# Owner checks

Each section belongs to a closed issue. Everything that works without a device, an account, a secret or an upstream release is done in code, tests and docs; the boxes below were **not** run by an agent. Tick a box (or delete the section) when done; open a new issue if a check fails.

## #2496 — TuneTrace: reading a real card

Done without a card and a phone: 120 synthetic photos of invented cards ([report](reports/2026-12-31-tunetrace-card-ocr.md)), and the way through the built app in headless Chromium (`npm run e2e:csp`). The entry in the Android manifest that opens the camera app was never tried.

- [ ] In the browser of a phone: scan a card no list has, "Add this card", "Read from card" opens the camera; for ten cards note how many need no typing or a small fix, and how long one takes.
- [ ] The same in the Android app.

Do not put photos or texts of real cards into the repository or an issue.

## #1478 — Android backup and phone transfer

Done without a device: the rule files were run through the rule parser of Android 8, 9, 11, 12 and 16 (AOSP classes) and are pinned by a test. No backup or transfer was made.

- [ ] Both steps of [android-release, "Testing backup and transfer"](operations/android-release.md#testing-backup-and-transfer-1478): nothing comes back from the cloud, a direct transfer to a new phone keeps names and scores.

## #965 — Capacitor 9 on real devices

Done without a device: migration against the `@capacitor/cli` 9.2 Android template, web build, `cap sync`, unit tests, and the APK build in CI (`android.yml`). The app was never started on Android.

Test build: artifact `nexumia-test-apks` of the `Android Build` run on the PR (`app-release.apk` is R8-shrunk and debug-signed). Locally, from the repo root with the Android SDK:

```bash
npm ci && npm run build && npx cap sync android
cd android && ./gradlew assembleRelease -PdebugSignedRelease   # app/build/outputs/apk/release/app-release.apk
```

A debug-signed APK cannot update an installed release build: uninstall that first (this deletes its local data).

- [ ] Install the **release** APK (R8) on a phone: splash screen, start, status bar and navigation bar readable in light and dark system theme.
- [ ] Safe areas in portrait and landscape, including one device on Android 14 or older if available; keyboard does not cover inputs.
- [ ] Android 17: the local network explanation appears once; after "Allow", LAN play with the companion server works. After "Not now", the Android settings path works.
- [ ] Back button: closes dialogs, then navigates, then exits. Closing the local network explanation with back or a tap outside shows it again on the next start.
- [ ] Wake lock: the screen stays on during a game.
- [ ] Device-to-device play without the companion server (WebRTC peers), on Android 17 after "Allow" and after "Not now".
- [ ] Room listener on the LAN: join a room hosted by it, on Android 17 after "Allow" and after "Not now".
- [ ] Android 14 or older: status bar colour, icon contrast and padding, also with the in-app theme opposite to the system theme; the splash screen fades out.
- [ ] Android TV: the checks under #917 with this build.

## #917 — Nexumia app on an Android TV

Done without a TV: manifest, banner and `TvDevicePlugin` (debug APK built with `@capacitor/cli` 8; `aapt2 dump badging` shows a leanback-launchable activity, the banner and no required features), and the pairing between a TV page and a phone page in two browsers over the public trackers. `main` is back on `@capacitor/cli` 8 (#946).

- [ ] Sideload the release APK on an Android TV ([android-release §6](operations/android-release.md#6-install-on-an-android-tv-sideload)): Nexumia appears in the launcher with its banner.
- [ ] The app starts on "Use as screen"; the remote's left/right moves the focus between "New code" and "Open the game hub", OK presses the button.
- [ ] Pair from a phone (code and QR scan): Melodiq network screen and a card table (`role=screen`) open; Back returns to a new code, Back again closes the app.
- [ ] "Open the game hub" stays on the hub; Back there returns to the code page.
- [ ] Melodiq on the TV WebView: YouTube background and pitch visuals run smoothly enough on a low-end TV.

## #665 — TypeScript 7 for the root package (upstream)

Blocked upstream: on 2026-12-26 `npm view typescript-eslint peerDependencies` still says `typescript >=4.8.4 <6.1.0` (8.77.0 and the canary) while `typescript` is at 7.1.2. With 7.1.2 in the root, `npm ci` stops with `ERESOLVE`; with `--legacy-peer-deps`, `tsc -b` passes unchanged but ESLint stops with "typescript-eslint does not support TS 7.0" (#2128). Nothing can be done in this repository before that changes, so `.github/dependabot.yml` ignores TypeScript majors for the root.

- [ ] When a `typescript-eslint` release accepts TS 7, remove the `typescript` entry under `ignore` in `.github/dependabot.yml`, bump the root `typescript` to 7.x (and `typescript-eslint`), keep `tsconfig` strictness, and run `npm run ci:gates && npm run build`; `check:lint-budget` must not rise.
- [ ] Pitfalls from #616: `server/` already pins TS 7 while ESLint uses the root TS; `tsc -b` writes `tsBuildInfoFile` under `node_modules/.tmp/`; tools on the TS JS API (`ts-api-utils`).

## #661 — real-device round of the party games

Only browser contexts were tested (`npm run e2e:multiplayer`). Decisions for the other points: [ADR-0008](adr/0008-party-lobby-leftovers.md).

- [ ] Play one full round of each party game from the lobby on real phones (Gartic Phone, GuessArt, Storyteller, Imposter/Werewolf if in the lobby, tabletop, Melodiq with phones as microphones) and note any failure in a new issue.
- [ ] Start Melodiq from the hub and pair a phone via the QR code (hub pairing screen kept by ADR-0008).

## #699 — Melodiq Notes leaderboard on the pults, colour-blind palette

Results model, stage leaderboard (#760), pult leaderboard and the palette are in code with tests.

- [ ] Play a song in perform mode with phones joined: at the end each phone shows the leaderboard with its own row marked; loading another song clears it; a phone joining between songs still sees it.
- [ ] The judgement glyphs (★ ● ✓ ✕ ▲) render (no empty boxes) on Android WebView, a TV browser and iOS.
- [ ] With the colour-blind palette on, check the colours on a TV (yellow "good" on the dark stage) and that the ✕ under missed notes does not collide with ledger lines or syllables.

## #703 — sharing tabletop games without GitHub PRs

The PR path is removed; sharing is the Share menu (export `.pcio` / `.json`, save to the companion). Round-trip tests cover the exporter. Third-party (`tts-workshop`) games cannot be exported (ADR-0005 D4); saving them to the companion stays allowed.

- [ ] Export `.pcio` and `.json` from the Share menu on desktop and in the Android app (blob download in the WebView), then import both on a second device.
- [ ] With a companion connected, Share → "Save to server" and see the game on another client.
- [ ] On a Steam Workshop import, both exports are disabled with the blocked text, and saving to the server still works.

## #571 — Melodiq Notes drum lanes

Lanes, keys, judging and the percussion setting are in code with tests ([ADR-0007](adr/0007-melodiq-notes-drum-lanes.md)).

- [ ] On a real e-drum kit, toms land on the intended lanes (Roland sends 45 for tom 2, which maps to the tom 3 lane, and 39 for tom 4 rim, which maps to percussion; a per-kit mapping may be needed); hi-hat edge 22/26 and tom 3 rim 58 behave as expected.
- [ ] With 7–8 lanes on a laptop/TV, lane width and the hollow (open) vs filled (closed) hi-hat are readable; tom colours on the phone pult's single tom pad are readable.
- [ ] Synth tom pitches and the percussion sound are distinguishable; display-only percussion is audible in "others" band mode.

## #662 — end-to-end encrypted MQTT rooms

Envelope, keys, retain policy and link handling are in code with fake-broker tests ([ADR-0009](adr/0009-mqtt-end-to-end-encryption.md)). `npm run e2e:multiplayer` ran on 2026-11-22 against a local MQTT-over-WebSocket broker (`MQTT_RELAY=ws://localhost:1884`, aedes): 20 of 21 scenarios passed; the one failure ("garticphone: watching host … lobby visits") and the "back to lobby" SKIPs came from the harness, which looked for buttons and fields the app no longer had there; it passes them since 2026-12-26 (#2176).

- [ ] Run `npm run e2e:multiplayer` once against the public brokers (blocked from the cloud sessions).
- [ ] On real phones: the invite link / QR carries `#…key=…`, a guest joins and plays a room game; `/party?room=<CODE>` without the key shows the encrypted-room hint; a Melodiq phone QR from the lobby still connects; a GuessArt/Storyteller "play over days" link (full and short QR) loads the game.
- [ ] If a GuessArt or Storyteller game from before 2026-11-22 is still open on two phones (#2520): both say that it has to be shared once more; after the host sent the new link, both go on with the same moves.
- [ ] Review the new privacy text in `public/datenschutz.html` / `public/privacy.html`.

## #557 — view requests and card offers between hands

State machine, authorization and sealed reveal are tested (`logic/__tests__/handRequests.test.ts`); the UI is type-checked and linted only.

- [ ] With 3 phones + host on an HTTPS origin: A asks B for specific cards and for N random cards; only A sees the faces (C and the TV keep backs), the faces revert after A closes the result; extending, reducing and withdrawing a pending ask updates B's notice; two requesters to B are answered separately.
- [ ] Offers: a chosen-card offer that is taken moves the cards face up into the receiver's hand only; a rejected random offer leaves them with the giver, who sees the rejection.
- [ ] Spectators have no request button; in local pass-and-play nothing shows over the handover cover; dialog and notices fit a 390 px phone.

## #563 / #564 — Melodiq Notes: scores per song, labels, hidden and renamed parts

Server routes (`POST /api/songs/:id/files` with `label`, `POST /api/songs/:id/merge`, `POST /api/notes/library/rescan`, `PUT /api/songs/:id/scores/:file/parts`) are covered by `server/test/song_library_links.test.js`; client logic by unit tests.

- [ ] With a companion server: "Save to Notes library" pre-selects the same-named song; a given name appears as the score label; "New song" creates a separate folder.
- [ ] "Move into another song…" moves scores, marks and labels into a Melodiq song and the source entry disappears; "Re-scan library" shows a folder added on disk without a restart.
- [ ] On the stage, a hidden part gets no player, is not offered on a joined phone and lowers the track count; "Synth backing" makes it audible in band mode Others/All (muted by default); a renamed part shows its name on stage and pult; both survive reloading the score.

## #604 — Melodiq sings from `ScoreSong`

Parity tests (solo, duet, golden, freestyle, rap fixtures) show identical notes, line breaks and scores through the old and new path; score-only songs are listed (`/api/songs?all=1`) and sing from the first score with a vocal part.

- [ ] With a companion server, sing a karaoke song with a `.txt` (solo and duet) and compare the score with an earlier run.
- [ ] Sing a song that has only a MusicXML with a lyric vocal part (+ bar marks): lyrics and pitch follow the mix. A phone that loads such a song needs its own companion connection (it fetches the score directly).

## #594 — REUSE and dependency licences

`reuse lint` (REUSE 3.3) passes for all files and `npm run check:licences` allows every production dependency of root, `server/` and `signaling/`; release archives get `THIRD_PARTY_LICENSES.txt`.

- [ ] Confirm that the brand and icon images are own work (list in [dependencies §1](tech/dependencies.md#1-reuse-compliance)). Optionally, replace `LocalGameGalaxy contributors` (chosen by an agent for Q25, #1173) with your legal name in `REUSE.toml`, README §8 and [dependencies §1](tech/dependencies.md#1-reuse-compliance).
- [ ] After the next release, open a server archive and check `THIRD_PARTY_LICENSES.txt` and `LICENSE` are inside.

## #634 — guitar strum direction

Rhythm rule, file marks (MusicXML bow marks, Guitar Pro `PickStroke`/`Brush`, tested with a hand-written GPIF) and per-part / per-bar overrides in `song.json` are tested.

- [ ] Load a real Guitar Pro file with pick-stroke marks and a MusicXML with bow marks: the arrows above the strums follow the file; a strummed song without marks shows down on beats, up on offbeats.
- [ ] Set "all down" and a per-bar override in the Parts dialog; both survive a reload of the song folder score.

## #636 — Melodiq song library

Grouping, filtering, store selection and the companion routes are tested (`test/melodiq_song_library.test.js`); the UI was not run in a browser by an agent ([ADR-0010](adr/0010-melodiq-song-library.md)).

- [ ] On a phone and a TV: the tabs All / Artists / Albums / Favourites / Playlists, search across tabs, the favourite heart and add-to-playlist work.
- [ ] With two API keys on the companion: a shared playlist is visible but read-only for the other user, a private one is invisible; legacy `playlists.json` lists appear once after the update (the old `/api/playlists` routes are gone, so older app versions lose playlist sync).
- [ ] With a local folder instead of the server, favourites and playlists stay on the device.

## #467 — one table session for all table games

Slice 3 (Spieltisch with mode picker) was already on `main`; slices 4 (dice games on one device), 5 (Kniffel/Qwixx with everyone on their own device) and 7 (390 × 844 layout pass with browser screenshots) are in code with tests. Two-page Playwright runs in one browser covered lobby, start, follow, roll and status.

- [ ] From the party lobby with 3 real phones over MQTT: Kniffel and Qwixx — the right player rolls and scores, Qwixx "Fertig" passes the roll on, a row closed by one player locks on every sheet, the game end shows everywhere; a phone reloaded mid-game keeps its Qwixx sheet.
- [ ] One device: Knister with 3 players (cover after each placement, a typed-in number becomes everyone's roll), Kniffel cover after each score, Qwixx with 2+ names ("fertig", cover, new game clears all sheets).
- [ ] Lobby on a 360 px Android phone and an iPhone with a notch: leave and "fertig" buttons clear the home indicator.

## #705 — host-only Lua runtime behind a flag

VM interface, sandbox, shim v1 (~45 functions), events, persistence and the flag are in code; a hand-written Lua script runs in real wasmoon under Vitest. The Worker and `.wasm` are precached. Corpus mods need Steam Workshop data, which the cloud sessions cannot reach.

- [ ] Import a Workshop mod with a scripted setup (with Steam access), switch on "Run Lua scripts (experimental)": `onLoad` and its buttons run on the host; phones receive only deltas; "Stop Lua scripts" restores the translator buttons.
- [ ] Run the TTS compatibility harness with Steam access and record the tier-C count before/after (also the input #706–#708 need).
- [ ] In a real browser and on a phone host: the Worker starts, a runaway script is stopped, the table stays consistent after a kill.

## #1144 — room listener in the Android app

Done without a device: the listener process, the plugin and the foreground service run on Android 14 and 17 emulators in CI (x86_64, host and guest in the same web view, listener crash included); the arm64 and 32-bit ARM binaries are built, never run. Steps with expected results: [android-release §5](operations/android-release.md).

- [ ] arm64 phone hosts from the app, a second phone joins with one scan over Wi-Fi and plays a game.
- [ ] The same without internet, and with the host phone as hotspot.
- [ ] The guest reloads and is back within seconds; the host puts the app in the background for 5 minutes, then the screen off for 5 minutes: the guest stays connected or reconnects.
- [ ] The notification appears while hosting (if allowed) and disappears on leaving the room and on swiping the app away.
- [ ] The APK installs and starts on a 32-bit Android TV.
- [ ] Battery use over an evening; the background check on a phone with an aggressive battery saver (Samsung, Xiaomi).

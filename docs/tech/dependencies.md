---
type: Reference
title: 'Licensing and dependency licences'
description: 'How the repository stays REUSE-compliant under AGPL-3.0-or-later, the licence of contributions, which files are third-party and under which licence, the production-dependency licence allow-list (scripts/check-licences.mjs), the THIRD_PARTY_LICENSES.txt in server archives, and the in-app source-code link.'
tags: [licensing, agpl, reuse, dependencies, compliance]
status: stable
generated:
  at: 2026-12-26T13:00:00Z
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-26T00:00:00Z
  method: '2026-12-26: ran reuse 6.3.0 lint and check:licences; 2026-12-11: compared android/ with node_modules/@capacitor/cli/assets/android-template.tar.gz; read the licence files of dictionary-de, dictionary-en, gradle-wrapper.jar META-INF/LICENSE and the lockfile licence fields of root, server/ and signaling/'
sources:
  - 'REUSE.toml'
  - 'LICENSES/'
  - 'scripts/check-licences.mjs'
  - 'scripts/lib/licences.mjs'
  - '.github/workflows/ci.yml'
  - '.github/workflows/release.yml'
  - 'src/features/settings/components/SourceCodeLink.tsx'
---

# Licensing and dependency licences

The project (web app, Android app, companion server, signaling tracker) is `AGPL-3.0-or-later` since 2026-10-26 ([LICENSE](../../LICENSE), README §8). This page lists what is not our own work and the checks that keep it that way (#594).

## 1. REUSE compliance

Every file has licence and copyright information per [REUSE 3.3](https://reuse.software/spec-3.3/). There are no per-file headers; [`REUSE.toml`](../../REUSE.toml) annotates paths and [`LICENSES/`](../../LICENSES/) holds each licence text.

| Files                                                                                                                                                                                                                                                                                                                                         | Holder                                                            | Licence                        | Evidence                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| everything else (own code, docs, brand assets, PWA/Android icons, `public/games/tabletop/*.json`)                                                                                                                                                                                                                                             | `LocalGameGalaxy contributors`                                    | `AGPL-3.0-or-later`            | LICENSE, `license` in all three `package.json`                                                                       |
| unchanged Capacitor Android template files and the `cap sync` outputs (`android/build.gradle` (except the plugin versions, moved by Dependabot), `settings.gradle`, `variables.gradle`, `capacitor.*.gradle`, `app/proguard-rules.pro`, the two `Example*Test.java`, default launcher/layout/style XML)                                       | 2017-present Drifty Co.                                           | `MIT`                          | byte-identical to `node_modules/@capacitor/cli/assets/android-template.tar.gz`; `@capacitor/cli` LICENSE             |
| template files changed for this app (`android/.gitignore`, `gradle.properties`, `gradle-wrapper.properties` (its `distributionSha256Sum` must stay, and move with the version, on `cap` or Gradle updates, #1479), `app/build.gradle`, `AndroidManifest.xml`, `MainActivity.java`, `values/strings.xml`, `values/ic_launcher_background.xml`) | Drifty Co. and LocalGameGalaxy contributors                       | `MIT AND AGPL-3.0-or-later`    | same template, file differs                                                                                          |
| `android/gradlew`, `android/gradlew.bat`                                                                                                                                                                                                                                                                                                      | the original authors (Gradle)                                     | `Apache-2.0`                   | own SPDX headers in the files                                                                                        |
| `android/gradle/wrapper/gradle-wrapper.jar`                                                                                                                                                                                                                                                                                                   | the original author or authors (Gradle)                           | `Apache-2.0`                   | `META-INF/LICENSE` in the jar                                                                                        |
| `src/games/wordle/data/words-de.ts`                                                                                                                                                                                                                                                                                                           | 1999-2016 Björn Jacke (igerman98)                                 | `GPL-2.0-only OR GPL-3.0-only` | `node_modules/dictionary-de/license`                                                                                 |
| `src/games/wordle/data/words-en.ts`                                                                                                                                                                                                                                                                                                           | 2000-2018 Kevin Atkinson and the SCOWL contributors               | `LicenseRef-SCOWL`             | `node_modules/dictionary-en/license` (copied to `LICENSES/LicenseRef-SCOWL.txt`)                                     |
| `CODE_OF_CONDUCT.md`                                                                                                                                                                                                                                                                                                                          | 2014 Coraline Ada Ehmke and the Contributor Covenant contributors | `CC-BY-4.0`                    | [contributor-covenant.org](https://www.contributor-covenant.org), version 2.1; only the contact address is filled in |

**Holder line (Q25, #1173).** The repository names no legal person (`LICENSE` is the bare AGPL text, the `package.json` files have no `author`, the only author wording is the project name), so own files carry the collective form `LocalGameGalaxy contributors`. The copyright owner can replace it with a legal name in the two annotations of `REUSE.toml`, in README §8 and in this section. The brand and icon images (`design/`, `public/pwa/`, `public/og-image.png`, `public/nexumia-icon.svg`, `src/assets/nexumia-*.svg`, the Android launcher and splash PNGs and `drawable-xhdpi/banner.png`, `linux/data/icons/hicolor/scalable/apps/de.nexumia.Ludus.svg`) are treated as own work under the default annotation; the maintainer has not confirmed this separately.

**Contributions (#1483).** Inbound = outbound: a contribution is licensed under `AGPL-3.0-or-later` or, in a file with another entry in `REUSE.toml`, under that file's licence; no contributor agreement and no DCO sign-off ([CONTRIBUTING §6](../../CONTRIBUTING.md#6-licence-of-contributions)). Contributors keep their copyright, so a holder named later (Q25) cannot relicense their parts without their consent.

The Android launcher and splash PNGs differ from the template's, so they are the app's own images. Fonts (`@fontsource-variable/*`, `OFL-1.1`) and icons (`@mui/icons-material`, MIT) come from npm, not from files in the repository. Workshop games are loaded at runtime and never stored here (Q21).

A new third-party file needs an override entry in `REUSE.toml` (and its licence via `reuse download <id>`); otherwise it inherits the AGPL default silently.

## 2. Dependency licence allow-list

`npm run check:licences` ([`scripts/check-licences.mjs`](../../scripts/check-licences.mjs)) reads the production entries (not `dev`) of `package-lock.json`, `server/package-lock.json` and `signaling/package-lock.json` and fails when a licence is missing or not on the allow-list. No install is needed.

- **Allow-list** ([`scripts/lib/licences.mjs`](../../scripts/lib/licences.mjs) `ALLOWED_LICENCES`): MIT, ISC, BSD-2/3-Clause, 0BSD, Apache-2.0, MPL-2.0, CC0-1.0, CC-BY-4.0, Unlicense, Python-2.0, BlueOak-1.0.0, LGPL-2.x/3.0, GPL-2.0-or-later, GPL-3.0, AGPL-3.0, plus, each with a reason: `Zlib` (pako), `WTFPL` (server: `truncate-utf8-bytes`), `OFL-1.1` (the two variable fonts). An `OR` expression passes when one side is allowed, `AND` needs all.
- **Aliases and overrides**: `MPL 2.0` → `MPL-2.0` (node-datachannel). Packages without a usable lockfile licence are pinned by `name@version` in `LICENCE_OVERRIDES` after reading the package: `fuzzy@0.1.3`, `khroma@2.1.0`, `compact2string@1.4.1` (metadata says `BSD`, README says MIT). A new version fails until someone checks it again.
- **Not allowed** (would fail): e.g. `GPL-2.0-only`, `SSPL-1.0`, `BUSL-1.1`, bare `BSD`. Add a licence only if it is compatible with AGPL-3.0-or-later; otherwise raise an open question.
- Status 2026-11-22: root 512, server 38, signaling 81 production packages, all allowed.
- **Security overrides** (npm `overrides`, root `package.json`; `ip` also in `signaling/package.json`): `nanoid` and `lodash-es` are raised past high advisories inside `@excalidraw/excalidraw`; `ip` (dependency of `bittorrent-tracker`, unmaintained, GHSA-2p57-rm9w-gvfp without a fixed version) is replaced by the maintained drop-in fork `@webpod/ip` (MIT). `bittorrent-tracker` only calls `ip.toString` in its UDP parser. Remove an override once the parent package depends on a fixed version itself.
- **SHA-256 without `crypto.subtle`**: `@noble/hashes` (MIT, no dependencies) hashes a phone's party secret (`src/lib/webrtc/logic/deviceSecrets.ts`, #2214), because plain-HTTP LAN pages have no `crypto.subtle`.
- **Dev only**: `fake-indexeddb` (Apache-2.0) is an in-memory IndexedDB for tests that run the real storage code, e.g. `src/games/tabletop/hooks/__tests__/serverGameId.test.tsx` (#1329).

Tests: `scripts/lib/licences.test.mjs` (`node --test`, part of `npm run test:scripts`).

- **Text recognition (#2496)**: `tesseract.js` and `tesseract.js-core` are Apache-2.0. The packages `@tesseract.js-data/eng`, `deu` and `fra` say MIT; the data in them (`4.0.0_best_int`) is made from [tessdata_best](https://github.com/tesseract-ocr/tessdata_best), which is Apache-2.0. Both are allowed. `vite.config.ts` copies the data to `public/tesseract/` (gitignored).

## 3. Where it runs

- **CI** (`ci.yml`, job "Deterministic Prechecks (no install)"): `fsfe/reuse-action` v6.0.0 (SHA-pinned) runs `reuse lint`; `npm run check:licences` follows. Both need no `npm ci`. GitLab runs the licence check through `npm run ci:gates` (no `reuse lint` there).
- **Release** (`release.yml`): the gates job runs `check:licences`; the server-binary job writes `THIRD_PARTY_LICENSES.txt` with `node scripts/check-licences.mjs --notice server --out …` (licence files from `server/node_modules/<pkg>/LICENSE*`) and copies it with `LICENSE` into every server archive. The Docker images have the licence text as `/app/LICENSE`, copied from `server/LICENSE` and `signaling/LICENSE` (copies of the root file, because the root is outside both build contexts, #1481). The CycloneDX SBOMs (#592, [ci-cd-pipelines](../workflows/ci-cd-pipelines.md)) list the same packages.
- Locally: `pipx run reuse lint` (or `pip install reuse`).

## 4. Source code offer (AGPL §13)

Settings → About shows a "Source code" section ([`SourceCodeLink.tsx`](../../src/features/settings/components/SourceCodeLink.tsx), keys `settings.source_*`) with the licence name and a link to `https://github.com/suitably/LocalGameGalaxy`. Forks that run a changed version for others must point it at their own source.

## 5. Modules bundled in the Linux app Flatpak

`linux/de.nexumia.Ludus.yml` ([linux-host-app](linux-host-app.md)) bundles the modules below; CI ("Linux app Flatpak") fails when a module is missing here or installs no licence files into `/app/share/licenses/de.nexumia.Ludus/<module>/`. The GNOME runtime (GTK, libadwaita, Python, ffmpeg) is not bundled. Every licence allows distribution together with the AGPL app. Updates: the weekly "Linux app update check" proposes new versions from the manifest's `x-checker-data` ([linux-host-app §6](linux-host-app.md#module-updates)); it does not edit this table.

| Module             | Version         | Licence                                       | Notes                                                                                                                                                                                                                                           |
| ------------------ | --------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phosh-toolkit`    | 0.15.0          | GPL-3.0-or-later                              | shared Python package of the Phosh apps                                                                                                                                                                                                         |
| `nodejs`           | 24.24.0         | MIT, with bundled parts under their own terms | official binary archives from nodejs.org (x86_64, aarch64), not built from source; the archive's `LICENSE` lists the bundled libraries (V8, OpenSSL, ICU, …)                                                                                    |
| `yt-dlp`           | 2026.12.12      | Unlicense                                     | PyPI wheel; with `yt-dlp-ejs` 0.9.0 (Unlicense AND MIT AND ISC, from PyPI metadata) for YouTube's JavaScript challenges; optional yt-dlp dependencies are not bundled                                                                           |
| `nexumia-listener` | this repository | AGPL-3.0-or-later                             | `listener/` built with the Go SDK extension; linked statically: pion (MIT), `gorilla/websocket`, `google/uuid`, `wlynxg/anet`, `golang.org/x/*` and Go itself (BSD), listed in `nexumia-listener/MODULES.txt` next to the licence files         |
| `nexumia-server`   | this repository | AGPL-3.0-or-later                             | `server/` built with `tsc`; its 35 production npm packages (MIT, ISC, BSD-3-Clause, WTFPL; `package.json` `license` fields read 2026-12-11) are listed in `nexumia-server/node_modules/PACKAGES.txt` in the bundle, next to their licence files |

The Android APK also bundles `io.github.junkfood02.youtubedl-android:library` 0.18.1 (GPL-3.0, Maven Central) for `SongStorePlugin.java`: yt-dlp 2025.11.12 (Unlicense), Python 3.12 (PSF-2.0) with its libraries from Termux builds (OpenSSL 3, SQLite, ncurses, readline (GPL-3.0-or-later), …), QuickJS (MIT), Jackson and commons-io (Apache-2.0). GPL-3.0 code may be combined with AGPL-3.0 code (section 13 of both). **Open before a release:** the archive brings no licence texts, so they are not in the APK yet ([ANDROID-SONG-HOST §5](../tasks/ANDROID-SONG-HOST.md#5-what-is-checked-and-what-is-not)).

The Android APK contains the same `nexumia-listener` (#1144); `listener/build-android.sh` puts `MODULES.txt` and the licence files into the APK under `assets/licences/room-listener/`.

The desktop host app ([desktop-host-app](desktop-host-app.md)) contains the server, the listener and its own program, linked statically with `fyne.io/systray` (Apache-2.0), `github.com/ncruces/zenity` (MIT), `github.com/godbus/dbus` (BSD-2-Clause), `golang.org/x/*` and Go itself (BSD-3-Clause). `listener/notices.sh desktop` appends their texts to `THIRD_PARTY_LICENSES.txt` in the package's `server/` folder. The AppImage file also starts with the [type2-runtime](https://github.com/AppImage/type2-runtime) (MIT, statically linked with musl, libfuse, squashfuse and zstd); **Unverified:** whether the texts of these parts must be added.

---
type: Task
title: 'Android app as Melodiq song host (without a companion server)'
description: 'Design and slices: the Android app searches USDB, downloads songs with a bundled yt-dlp and plays them from its own storage; what is built, what no device has confirmed yet, and the choices taken.'
tags: [android, capacitor, melodiq, songs, usdb, yt-dlp, spec]
status: draft
generated:
  at: 2026-12-27T09:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-27T00:00:00Z
  method: 'section 2 written with the code of slices 1 to 3; nothing was run on a device (section 5)'
sources:
  - '../../src/lib/deviceSongs/'
  - '../../android/app/src/main/java/com/localgamegalaxy/melodiq/SongStorePlugin.java'
  - '../tech/song-pipeline.md'
  - 'https://github.com/JunkFood02/youtubedl-android'
---

# Android app as Melodiq song host (without a companion server)

Goal: the phone that hosts the party also has the songs. The app comes first; a companion server stays the fallback and for those who want its extras. The room listener ([ROOM-LISTENER](ROOM-LISTENER.md) §6) already lets the app host rooms alone; songs were the missing part.

## 1. Smallest end-to-end path

1. The host opens Melodiq in the app; no server was ever entered.
2. "Search online" asks USDB (sign-in once, own USDB account).
3. A tap downloads the lyrics from USDB and the recording from YouTube into the app's storage.
4. The song is in the library, plays offline afterwards, and phones in the room can request it.

## 2. Design

**Who answers.** Melodiq asks for searches and downloads with `melodiqFetch('/api/usdb/…')`. While the app has the native song store and no companion server is in use (`isDeviceSongHost()`: none entered, or switched off), the same requests are answered in the app (`src/lib/deviceSongs/deviceSongApi.ts`) instead of by a server. The search view, the download list, queue placeholders, retry and phone requests (`handleHostApiRequest`) work unchanged, with the phone policy of `phoneApiPolicy.ts` in front; a download it marks `newSongsOnly` leaves a stored song as it is (403, #2233). No second download UI and no new setting. A server that is entered and on wins; songs on the device stay listed next to its songs.

**Third source.** `source: 'device'` next to `'server'` and `'local'`. A song is an UltraStar folder in the app's private storage (`files/songs/<Artist - Title>/`), the layout of [song-pipeline §5](../tech/song-pipeline.md#5-song-folder-layout). There is no index file: the folder list is the truth, read with the same scanner as a local folder (`scanLocalDirectory`) over a virtual directory (`deviceDirectory.ts`). Files reach the page through Capacitor's local file server and are handed on as file handles, so playback and the transfer to a network TV screen work as with local folders. Ids: `device:<folder>/<file>.txt`.

**Split native / TypeScript.** Native code does only what a page cannot: files, yt-dlp, and requests to USDB (no CORS there), with the login. Parsing and `.txt` rewriting are the server's own pure files, imported from `server/src/plugins/melodiq/services/` (`usdbHtml.ts`, `htmlText.ts`, `ultrastarTxt.ts`), as the draw pot client already does with its core. A copy would drift each time USDB changes its pages.

**Limits by design.** Songs are deleted with the app. The plugin takes only an 11-character YouTube id, never an address, and builds the URL itself (same rule as PR #2218 for the server). The USDB password is encrypted with a key of the Android Keystore, never leaves native code, and is sent only to `usdb.animux.de`.

## 3. Choices taken

Both are open maintainer choices of the earlier plan; recorded as Q52 and Q53 in [open-questions](../open-questions.md).

| Choice             | Taken                                                     | Why                                                                                                                                                                                                                                                                                                                                           |
| ------------------ | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| YouTube extraction | bundled yt-dlp (`io.github.junkfood02.youtubedl-android`) | Same engine as the server, can update itself in the app, on Maven Central, GPL-3.0 (may be combined with AGPL-3.0, section 13). NewPipeExtractor (GPL-3.0-or-later) is far smaller, but it is published only on JitPack and every YouTube change needs a new APK. Price: about 14 MB more per ABI; the one APK carries three, so about 45 MB. |
| Distribution       | APK from GitHub releases only                             | Already so today. A YouTube downloader and code that is loaded after the install both break Google Play's rules.                                                                                                                                                                                                                              |

## 4. Slices

| #   | Slice                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------ |
| 1   | Shared USDB parsing (`usdbHtml.ts`), plugin wrapper, USDB client, download queue, request router — TypeScript with tests |
| 2   | Melodiq: third source, library merge, empty state, USDB sign-in, delete, phone requests                                  |
| 3   | Native plugin: storage, USDB session, yt-dlp download and search, cancel; unit tests on the JVM                          |
| 4   | Run on a real phone (section 5) and fix what it shows                                                                    |
| 5   | Download goes on in the background (foreground service); today Android may stop it when the app is not on screen         |
| 6   | Import UltraStar folders from the phone's storage (no YouTube, no account)                                               |
| 7   | "Change video" for device songs, downloaded videos (needs ffmpeg, about 20 MB more per ABI)                              |
| 8   | Melodiq Notes and "played tonight" recipes from device songs                                                             |

Slices 1 to 3 are written; slice 4 decides whether they work.

Out of scope: vocal separation and lyric alignment (about 4 GB RAM and Python with PyTorch), sheet music, sharing the library with other devices. Songs can be sung with the original vocals.

## 5. What is checked and what is not

Checked: the TypeScript side with a fake plugin (search, queue, cancel, delete, library, sign-in); the plugin's path rules, USDB session and yt-dlp arguments with JVM tests; the arguments and the search output format against the bundled yt-dlp 2025.11.12 with a made-up video. The new Java files compile with `javac` against API 23, the Capacitor sources and youtubedl-android. The Gradle build has not run yet (no Android SDK here); `android.yml` does it on a pull request.

**Unverified** (no device, and neither YouTube nor USDB, was reachable where this was built):

- [ ] The whole path of section 1 on a phone, with the release build too (R8 rules for Jackson and youtubedl-android).
- [ ] Python starts from the unpacked libraries, on Android 8 and on Android 17 (16 KB pages), and on a 32-bit device.
- [ ] YouTube's M4A without ffmpeg's container fix-up plays, seeks and reports its length in the WebView.
- [ ] USDB sign-in: Capacitor puts the WebView's cookies on every connection of the app; `SongHttp` removes USDB's before and after each request.
- [ ] The weekly yt-dlp update. The library loads the release from GitHub over HTTPS without comparing a checksum (the server does compare one, #1538).
- [ ] Reading 100 and more songs at the start is fast enough: every `.txt` is fetched on its own.
- [ ] A download survives a locked screen (probably not, slice 5).

Before a release that contains this:

- [ ] Licence texts of what youtubedl-android brings (Python, OpenSSL, SQLite, ncurses, readline, QuickJS, yt-dlp, …) in the APK, as the room listener has them, and the source offer the GPL asks for ([dependencies §5](../tech/dependencies.md#5-modules-bundled-in-the-linux-app-flatpak)).
- [ ] [Privacy notice](../tech/privacy-notice.md): the app itself then contacts usdb.animux.de, YouTube and GitHub, and stores a USDB login.

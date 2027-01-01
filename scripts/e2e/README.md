# Browser end-to-end tests

Playwright runs. CI runs `smoke.mjs` and `offline-host.mjs` in the job `e2e-smoke` (informational, not yet required); the others are manual. `playwright` is a dev dependency; each needs a Chromium (`npx playwright install chromium`, or `CHROME`).

| Script                        | Command                     | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `smoke.mjs`                   | `npm run e2e:smoke`         | The built app: hub tiles, one game move, `security.txt`, offline reload from the precache, rules text of an imported game (`importedRules.mjs`), first visit with slow and with missing texts (`firstVisit.mjs`), a finger on the settings sliders (`sliderTouch.mjs`), the row that adds a game folder, the tunnel chip and the paths in the lists of game and song folders (`gameFolders.mjs`), the rows of a large song library (`libraryRows.mjs`), dice, setup and start with the keyboard only (`keyboardFocus.mjs`), the scores of four darts players above the number pad of a phone (`dartsScores.mjs`), board sizes of Sudoku and Word Guess (`boardSize.mjs`), the line that says what to do in the card games (`cardTable.mjs`), what is chosen in a contrast theme (`forcedColors.mjs`), the colour scheme of scroll bars and number fields (`colorScheme.mjs`), the printed score sheet of Five Dice (`printSheet.mjs`), the fonts of the buttons in four games (`gameFonts.mjs`), the column of the start screens and the margins of the settings (`setupScreens.mjs`), the shadow of the Start bar on six setup screens (`startBarShadow.mjs`), one press on the test of a new GitHub token (`githubToken.mjs`), when the QR scanner library is loaded, and a scan offline (`scannerOnDemand.mjs`) |
| `webrtc-multiplayer.mjs`      | `npm run e2e:multiplayer`   | Melodiq phone pairing and lobby ↔ game over the brokers; see its header                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `app-update.mjs`              | `npm run e2e:app-update`    | A new build while a game, the hub or the settings are open (see below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `offline-host.mjs`            | `npm run e2e:offline-host`  | Hosting with the web host gone; what a `http://<LAN-IP>` page lacks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `content-security-policy.mjs` | `npm run e2e:csp`           | The pages and features under the headers of `public/_headers` (see below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `room-listener.mjs`           | `npm run e2e:room-listener` | Party rooms over the room listener, including a host handover (see below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## App update

How an open app takes a new build ([update policy](../../docs/tech/deployment.md#2-web-spa)); run it after a change to the PWA settings in `vite.config.ts` or to `src/lib/appUpdate.ts`. Serves the built app itself, on free ports, and takes about 15 seconds.

```sh
npm run build
npm run e2e:app-update
```

No page is reloaded by itself; the hub asks with a toast, a game shows none, "Reload" in the toast and in Settings → About loads the new build, and a hub in one tab does not reload a game in another. `DIST=<folder>` tests another build, `SHOTS=<folder>` saves a screenshot, `CHROME` sets the browser. Not covered: a deploy that changes chunk names, iOS and the Android app.

## Content security policy

Run it after a change to `public/_headers`, or when a feature loads code, a worker, a frame or media in a new way. Serves the built app itself with those headers and takes about 25 seconds.

```sh
npm run build
npm run e2e:csp
```

Opens the hub, settings, party lobby and every game, then draws and pastes links on the GuessArt canvas, starts the Lua worker of imported tables, scans with a fake camera, reads the photo of an invented card in TuneTrace (again without a connection), records and plays audio, installs the service worker and runs offline; any violation fails. It also checks that another page cannot frame the app and that an injected inline script does not run. YouTube is answered locally, so a real video, a song from a real server and iOS are not covered.

## Offline host

The measurements behind [ADR-0016](../../docs/adr/0016-one-web-origin.md); run it after a change to the PWA settings in `vite.config.ts`. It uses the built app and the built server, starts both itself (ports 4973 and 3979) and takes about 20 seconds.

```sh
npm run build
cd server && npm ci && npm run build && cd ..
npm run e2e:offline-host
```

1. **LAN page:** `http://<LAN-IP>` has no secure context, service worker, microphone or WebCrypto, but opens a data channel. Needs a non-loopback IPv4 address.
2. **Web host gone:** after one visit the web host is stopped; the pairing link still opens, pairs with the companion server, games load from the precache, and GuessArt's canvas opens in German and English, takes a line, keeps pasted Mermaid text as text and copies it as SVG without a reload (`offlineDrawing.mjs`, #2597).

The hosted origin is a `localhost` page here, so Local Network Access is not covered. `SHOTS=<folder>` saves screenshots, `CHROME` sets the browser.

## Room listener

Not in CI because it needs Go and starts two companion servers.

```sh
cd server && npm ci && npm run build && cd ..
npm ci
npm run e2e:room-listener
```

It builds `listener/`, starts one server per host device (ports 3977 / UDP 47840 and 3978 / UDP 47841, both must be free) with its data in a temporary folder, starts the dev server unless `http://localhost:5173` already answers, and prints one `PASS` / `FAIL` line per check.

1. **Lobby:** the host's QR code carries `wd=`, a guest connects directly; guest reload (also without `wd=` in the address) and host page reload.
2. **Room game** (Dice Grid): the guest rolls and places, both see the state; the guest reloads inside the game and gets it back.
3. **Host handover** (ADR-0015): a second device with its own server joins as a guest, the host hands over, and the old host and a third guest follow to the new listener.
4. **Handover in a running game** (#1147): Imposter runs, the host hands over, and the game goes on on the second device with every card and move kept.
5. **Host lost in a running game** (#1146, #1147): the same, but the host chose the second device as backup first, and then its browser and server are gone; the third guest moves over by itself (takes about a minute).
6. **Host lost in a card game** (#1147): the same with Schwimmen, device A only showing the table: the guest moves right after the loss, and on the new host the cards are the same and the move counts (#2169).
7. **Lost device key** (#1228): during Imposter a guest's key is deleted; it gets no card and says why, the host is asked with the same code, allows the device, and the guest plays on.
8. **Handover on the free Spieltisch** (#1214): a guest draws cards, the host hands over from its lobby, and the second device runs the table with the same draw pile and hand.
9. **Host lost on the free Spieltisch** (#1214): the same with the second device as backup and the first one gone.

No host name except `localhost` resolves in the test browser, so neither a broker nor a relay can carry the room. The devices are browser contexts on one machine: it says nothing about Wi-Fi, firewalls or phone browsers. The machine needs a non-loopback IPv4 address.

| Variable       | Default                 | Meaning                                                    |
| -------------- | ----------------------- | ---------------------------------------------------------- |
| `SCENARIOS`    | `1,2,3,4,5,6,7,8,9`     | Scenarios to run; 2 plays in the room of scenario 1        |
| `LISTENER_BIN` | built from `listener/`  | A prebuilt `nexumia-listener` (then Go is not needed)      |
| `BASE_URL`     | `http://localhost:5173` | The app; must be a `localhost` page (Local Network Access) |
| `CHROME`       | Playwright's Chromium   | Path of the browser                                        |

After a failure the screenshots and `log.txt` stay in the temporary folder it names.

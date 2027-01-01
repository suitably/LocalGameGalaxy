---
type: Howto
title: 'Test script: host features on real devices'
description: 'Manual test of library sharing, pairing, streaming, separation on another host and the party offer on a Linux phone and a computer; under an hour, with a ten-minute core path.'
tags: [owner, manual-checks, devices, hosts, sharing, pairing, separation]
status: draft
generated:
  at: 2027-01-01T06:00:00+00:00
  by: claude-code
verified:
  by: claude-code
  at: 2027-01-01T00:00:00Z
  method: 'labels read from public/locales, linux/po and desktop/internal/locales; routes, limits and behaviour grepped in server/src at 584c5a1; no case was run'
sources:
  - 'server/src/plugins/share/'
  - 'server/src/core/hostLink/'
  - 'server/src/core/discovery/'
  - 'linux/ludus/'
  - 'public/locales/'
---

# Test script: host features on real devices

None of these features has been run on real hardware. Nothing below was run by an agent: expected results come from the code and docs. Wording of rules: [server-security §3b to §3d](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7).

- **Phone:** Linux phone with "Party Games" ([linux-host-app](../tech/linux-host-app.md)).
- **Computer:** host with the AI tools, as Nexumia Host ([desktop-host-app](../tech/desktop-host-app.md)) or Docker.
- **Web app:** `games.nexumia.de`, opened with **Open Game / Spiel öffnen** on the host it should talk to (Docker: the pairing link in `docker logs nexumia-server`, opened on that computer).
- Labels are written **English / Deutsch**.
- **Core path (about 10 minutes): cases 1 to 4.**
- All cases: plan 45 to 60 minutes; separation time depends on the computer. Cases 9 and 11 are optional.

## Preparation

### Versions

The features are in no release as of 2027-01-01: Nexumia `v1.7.0` and `ludus-v1.3.2` are older. Use builds that contain commit `584c5a1` or later.

| Host     | Where to get it                                                                                                                                                                                                              | Where to see the version                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Phone    | A stable Party Games newer than 1.3.2, if released; else **Party Games (Nightly)** from `flatpak.nexumia.de` (separate data; do not run both at once)                                                                        | Menu → **About Party Games / Info zu Party Games**; Nightly shows `1.3.2 (main · <commit>)` |
| Computer | Nexumia Host from a release newer than 1.7.0; else GitHub → Actions → "Desktop host app" → Run workflow on `main`, artifact `desktop-nexumia-host-…` (automatic runs skip changes to `server/`, so do not take the last one) | Control page, small text; a hand-started build says `v0.0.0-dev`                            |
| Docker   | `nexumia/nexumia-server:full` (`latest`, the compose default, has **no** AI tools). Use `network_mode: host` instead of `ports:`, or cases 1 and 5 cannot work                                                               | The image you pulled; `/api/info` says `1.7.0` for old and new builds alike                 |
| Web app  | Reload until current                                                                                                                                                                                                         | Settings → About / Info → **App version / App-Version**                                     |

- **Unverified:** the next version numbers, and that each download above is up to date when you run this.
- Check for the AI tools: on the computer a song's **More actions / Weitere Aktionen** (⋮) menu offers **Separate vocals (UVR AI) / Gesangsspur trennen (UVR AI)**. Nexumia Host does not bundle them; `audio-separator` must be installed on the computer (**Unverified** how the app finds your install).
- Firewalls: allow TCP 3000, TCP 47801 and UDP 5353 on both. Both on the same Wi-Fi, with internet (party rooms).

### Songs

You need two short karaoke songs, **Song 1** and **Song 2** (UltraStar folder: `.txt` plus audio, with vocals, not separated). Download them in the game on the computer, or copy folders you have into its song folder (default: `Music/Nexumia`; Docker `./music`) and restart its server.

On the computer, make **Song C** from Song 1: copy the folder as `Song C`, change `#TITLE:` in its `.txt` to `Song C`, then change the audio bytes (it still plays):

```bash
printf '1' >> "Song C/<audio file>"
```

Restart the computer's server (Nexumia Host: **Stop server**, **Start server** / **Server stoppen**, **Server starten**; Docker: `docker restart nexumia-server`). A copied or edited folder is only read at a server start. The phone starts with none of these songs.

### Reset pairing

- Normal: on the sharing host **My devices / Meine Geräte** → **Revoke / Entziehen**; on the other **Remembered devices / Gemerkte Geräte** → **Forget / Vergessen**. Do it for both directions.
- Hard: stop both servers, delete `share-grants.json`, `share-hosts.json` and `host-link-trust.json` (keep `host-link-identity.json`). Phone: `~/.var/app/de.nexumia.Ludus/data/de.nexumia.Ludus/` (Nightly: `de.nexumia.Ludus.Devel` twice). Nexumia Host: `server/` in its [data folder](../tech/desktop-host-app.md#4-files). Docker: `./config/`.

### Where to look when something fails

| Host     | Log                                                             |
| -------- | --------------------------------------------------------------- |
| Phone    | Row **Server Log / Serverprotokoll** (Ctrl+L)                   |
| Computer | Control page → **Server log / Server-Protokoll** → **Copy log** |
| Docker   | `docker logs nexumia-server`                                    |

Web app on the computer: also the browser console.

## Cases

### 1. Find the computer and copy songs with a one-time code (core)

PRs #2584 (find), #2522 (Party Games), #2524.

1. Computer web app: Settings → **Connectivity** → **Share library between two servers / Bibliothek zwischen zwei Servern teilen**. Check that **Show this host on the network / Diesen Host im Netzwerk anzeigen** is on.
2. Under **Share my library / Meine Bibliothek teilen** press **Share with one device / Mit einem Gerät teilen**. Leave **Remember this device** off.
3. Phone: **Get Songs from Another Host / Songs von anderem Gastgeber holen**. Under **Hosts on This Network / Hosts in diesem Netzwerk** tap the computer.
4. Type the code, **Connect / Verbinden**, accept **Your Responsibility / Deine Verantwortung** with **Understood / Verstanden**.
5. Select Song 1 and Song C, **Copy / Kopieren**.

**Must see:** the computer's name in the list, the address filled in; both songs end **Copied / Kopiert**; the computer shows that the phone is connected; the phone's **Songs** row counts 2.

**Failure:** **None found yet / Noch keiner gefunden** after a minute (UDP 5353, guest Wi-Fi with client isolation, Docker bridge; type the address and note it). Connect fails: TCP 3000 or an expired code. See the phone's Server Log.

### 2. Pair the two hosts with a check code (core)

PRs #2527, #2548, #2552.

1. Computer: turn on **Remember this device / Dieses Gerät merken**, then **New code (ends the current share) / Neuer Code (beendet die laufende Freigabe)**.
2. Phone: **Disconnect / Trennen**, tap the computer again, turn on **Remember This Device / Dieses Gerät merken**, enter the code, **Connect**.
3. Both show **Compare the check code / Prüfcode vergleichen**. Compare the 12 characters.
4. Answer **Matches / Stimmt überein** on **both**.

**Must see:** the same code on both. Computer: the phone under **My devices**. Phone: the computer under **Remembered Devices**. Both say **Paired for the encrypted connection / Für die verschlüsselte Verbindung gekoppelt**. **Disconnect**, then one tap on the remembered computer connects without a code.

**Failure:** different codes (answer **Does not match / Stimmt nicht überein** and report it); **Waiting for the check code** stays (one side not answered; it lapses after 10 minutes); **Away / Nicht da** (TCP 47801 blocked on the computer).

### 3. Separate a song's vocals on the computer (core)

PRs #2531 (request), #2579 (song list).

1. Computer: **My devices** → turn on **This device may ask for vocal separation / Dieses Gerät darf um Gesangstrennung bitten** for the phone.
2. Phone: row **Songs**. Check both songs say **Not separated / Gesang nicht getrennt**.
3. Song 1: **Separate Vocals on <computer> / Gesang auf <Computer> trennen**.
4. Wait. Leave the list open.

**Must see:** states such as **Waiting for its turn**, **Separating vocals on <computer> – n %**, then **Vocals separated / Gesang getrennt**; vocals and instrumental files in Song 1's folder on the phone. The computer already has this recording, so nothing large is uploaded.

**Failure:** a line above the list instead of a button says why (not allowed, not installed, away, pair again); **Separation failed: …** (computer's Server log).

### 4. Stream a song, download it, lose the computer (core)

PR #2539.

1. Phone: **Open Game** → Melodiq. Song 2 is listed with **On <computer> / Auf <Computer>**.
2. Play it, seek once. Check on the phone's **Songs** row that the count is still 2.
3. While it plays, stop the computer's server.
4. Start the server again, reload the library on the phone.
5. Song 2 → ⋮ → **Download to this device / Auf dieses Gerät herunterladen**.

**Must see:** playback without a copy; after stopping, **<computer> cannot be reached any more, so the song ended. / … deshalb wurde der Song beendet.** and **Songs from <computer> are not available right now.**; they return within about half a minute; after step 5 the tag is gone, **The song is on this device now**, count 3.

**Failure:** Song 2 not listed (is **Show its songs in my library / Seine Songs in meiner Bibliothek anzeigen** on under the remembered computer?); stutter or endless loading (note the Wi-Fi; phone's Server Log). A short song may be buffered completely and play to the end after step 3; that is not checked then.

Song 2 is now on the phone, not separated.

### 5. The party host offers its library in one tap

PR #2551. Also sets up case 6.

1. Computer, prepare: separate **Song 2** and **Song C** with ⋮ → **Separate vocals (UVR AI)**. Before Song C, run `printf '2' >> "Song C/<audio file>"` and restart the server. In Song 1's `.txt` change one syllable of one note line, save as UTF-8, restart again.
2. Computer web app: open **Party room** from the hub. Phone: scan its QR code with the camera, so it opens in the browser that **Open Game** uses.
3. Computer, lobby: **Share my library with <name> / Meine Bibliothek mit <Name> teilen**.
4. Phone: on **<name> offers you their library / <Name> bietet dir die eigene Bibliothek an** press **Look / Ansehen**. If asked, keep or end the old connection as offered.

**Must see:** no code typed; on the computer **<name> has the offer**, then **opened the offer** / **can read your library**; on the phone the pull page, with nothing copied by itself.

**Failure:** a line instead of the button (**their device has no key** or **their host has no library**: is **Direct Party Rooms / Direkte Partyräume** shown as available on the phone?); **The two hosts cannot reach each other** (TCP 3000 on the computer). If the party part fails, note it and connect from **Get Songs** instead to go on.

### 6. Separated versions and lyrics for songs you have

PRs #2554, #2583, #2524. Same page as the end of case 5; web app or **Get Songs**.

1. Wait for **Separated versions of songs you have / Getrennte Versionen deiner Songs** and the lyrics comparison to finish.
2. Song 2: **Add / Hinzufügen**.
3. Song C, under **Different recording / Andere Aufnahme**: **Take their version / Seine Version übernehmen** (Ludus: **Take Theirs / Seine nehmen**), read the question, confirm.
4. Song 1: **Take their lyrics / Deren Text übernehmen** (Ludus: **Take Lyrics / Text nehmen**).
5. Play all three on the phone.

**Must see:** Song 2 gets only the two tracks. Song C gets their audio, lyrics and tracks; the old recording is gone; title and favourites stay. Song 1 shows your changed syllable, keeps its stems, and has a hidden `.<name>.txt.<time>.bak` beside the `.txt`.

**Failure:** no offer for a song (folder or `.txt` name differs; `.txt` not UTF-8; computer not restarted after the change; reconnect, as the comparison runs once per connection); a track out of sync (report it); **Differs / Abweichend**.

### 7. Every new song is separated by itself

PRs #2540, #2560.

1. Phone: turn on **Separate New Songs Automatically / Neue Songs automatisch trennen** → **Turn On / Einschalten** (the count may be 0).
2. Phone terminal: copy Song 2's folder (without its stem files and without the stem lines in the `.txt`) as `Song D`, set `#TITLE:Song D`, run `printf '3' >> "Song D/<audio file>"`.
3. Turn **Run Server / Server ausführen** off and on.
4. Open **Separation Queue / Trennungs-Warteschlange**.

**Must see:** Song D in the queue without any tap, **1 running on <computer>**, then **Vocals separated** in **Songs** with the stems on the phone. This is also the upload to the computer, where Song D now appears in the library.

**Failure:** queue empty (the folder is only found at a server start); the line on the queue row says why nothing is sent.

### 8. Computer away and back, restart in the middle

PRs #2540, #2531.

1. Stop the computer's server.
2. Phone: make `Song E` like Song D with `printf '4444'`, restart the phone's server.
3. Check the queue, then start the computer's server.
4. While it says **Separating**, quit Party Games (Ctrl+Q) and start it again.
5. For a second song (`Song F`, `printf '55555'`), restart the **computer's** server while it separates.

**Must see:** step 3: **The other device is away. The songs wait / … Die Songs warten**, no failure counted, sending starts within about a minute. Step 4 and 5: both songs still end **Vocals separated**; no duplicate entry.

**Failure:** **Failed** after the restart (note the reason; **Try Again / Erneut versuchen** must work); a song stuck in **Separating** (both logs).

### 9. Another way to the computer, and a new address (optional)

PRs #2552, #2584.

1. New address: move the computer to another connection (cable instead of Wi-Fi), so its IP changes.
2. Phone, **Get Songs**: tap the remembered computer, type nothing.
3. Outside: connect phone and computer over your VPN, or forward a router port to the computer's TCP `47801` (a pass-through TCP proxy also works by design; one that ends TLS cannot).
4. Phone: type `<address>:47801` (or the forwarded `name:port`) in the address field, then tap the remembered computer.

**Must see:** step 2 connects at the new address by itself. Step 4 connects and lists songs. Never forward port 3000.

**Failure:** **Away** after step 2 (discovery blocked; it works only in one local network); step 4 refused (port not carried unchanged).

### 10. Wrong key refused; revoke and forget stop a transfer

PRs #2545, #2552.

1. On any computer in the Wi-Fi, with an unknown key:

   ```bash
   openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj /CN=x -keyout k.pem -out c.pem
   curl -k --cert c.pem --key k.pem https://<computer>:47801/api/share/manifest
   curl -k https://<computer>:47801/api/share/manifest
   ```

2. Computer: make `Song G` with `#MP3:big.mp3` and `truncate -s 900M big.mp3`, restart the server. Phone: turn automatic separation **off**.
3. Phone: **Get Songs**, **Disconnect**, connect with a tap on the remembered computer, copy Song G. While it copies, computer: **Revoke / Entziehen** the phone.
4. Pair again (case 2), **Disconnect** and reconnect the same way, copy Song G, and while it copies **Forget / Vergessen** the computer on the phone.

**Must see:** step 1: `403` with code `not_paired`, then `401` without a certificate. Step 3: the copy stops within seconds with **Failed**; the computer's songs leave the phone's library. Step 4: the copy stops; no partial song in the **Songs** list.

**Failure:** step 1 returns a song list (report at once); the copy runs to the end (if the Wi-Fi is too fast, use a larger file and repeat).

### 11. Limits and refusals (optional)

PRs #2531, #2552. Pair again first; let automatic separation stay off.

1. **Too large to separate:** phone: a song folder `Song H` with `#MP3:big.mp3` and `truncate -s 450M big.mp3`; restart, then **Separate Vocals on <computer>**.
2. **Too large to copy:** computer: Song G's file with `truncate -s 9G big.mp3`; restart; phone: copy it.
3. **Disk full (only if the phone has less than 7 GB free):** the same with `truncate -s 7G`.
4. **Lyrics file pointing outside:** computer: a song `Song I` with the line `#COVER:../outside.jpg` in its `.txt`; restart; phone: copy it.
5. Delete Songs G to I on both.

**Must see:** 1: refused with **The song is too large: at most 400 MB.** (may show inside **Separation failed: …**). 2: **“big.mp3” is too large to copy** (hashing 9 GB on the computer takes a while first). 3: **Not enough free space on this phone for “big.mp3”**. 4: the `.txt` is not stored on the phone and is named as left out (**Kept yours, they differ: …**, although you had none).

**Failure:** any of them copies or uploads completely; the phone's server stops.

## Results

Devices: P = phone, C = computer (desktop app), D = computer (Docker), S = second person's host.

| Case                                 | Devices | Result (ok / fail / skipped) | Note |
| ------------------------------------ | ------- | ---------------------------- | ---- |
| 1 Find and copy with a code (core)   |         |                              |      |
| 2 Pair with check code (core)        |         |                              |      |
| 3 Separate on the computer (core)    |         |                              |      |
| 4 Stream, lose, download (core)      |         |                              |      |
| 5 Party offer                        |         |                              |      |
| 6 Separated versions and lyrics      |         |                              |      |
| 7 Automatic separation               |         |                              |      |
| 8 Away, back, restart                |         |                              |      |
| 9 VPN or forwarded port, new address |         |                              |      |
| 10 Wrong key, revoke, forget         |         |                              |      |
| 11 Limits                            |         |                              |      |

A second person's host (S) can take the computer's or the phone's place in cases 5 and 6, as party guest or host.

## Known limits, not defects

From the open points of the pull requests above:

- One share at a time per host; a new code ends the current one. The guest's offer notice shows in the party lobby only, and a reloaded host page forgets the offer.
- One-time shares are LAN only and use the plain port; so does the first connection right after pairing.
- Forgetting a host on one side does not remove the entry on the other; revoke it there.
- Discovery does not cross VPNs, forwarded ports, other subnets, guest Wi-Fi or Docker bridge networks. Names in the list are claims by whoever sends them.
- Separated versions and lyrics are matched by song id, which includes folder and `.txt` name; the same song filed differently is not offered. The comparison runs once per connection.
- Lyrics synced by AI before the `#AISYNC` mark existed are not known as AI-synced. The `.bak` files are never listed or cleaned up.
- With **Show on TV**, a song of a host that goes away does not get the "song ended" message. Guests' phones see the other host's songs only after they reload the list.
- Automatic separation: songs removed from the queue, or downloaded by Melodiq Notes, before this version are queued once more. A song is given up after 3 tries.
- Only vocal separation can be asked of another host, not AI lyrics sync. A failed request leaves the uploaded song in the computer's library.
- The song list of Party Games cannot edit, delete or play. Server error texts without a translation stay English.

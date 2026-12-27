# Open questions & unresolved contradictions

Living list. Each item: what is unclear or broken, the evidence, what would resolve it. When resolved, move the answer into the owning doc, delete the item here, and record it in [log.md](log.md). Items tagged **[user]** need a decision by the maintainer; agents must not pick a side silently.

Found by the [2026-10-18 docs-vs-code audit](reports/2026-10-18-docs-vs-code-audit.md) unless noted.

## Open

- Q42 **[user]** Stammtisch help grant: the decision of 2026-11-22 ([STAMMTISCH](tasks/STAMMTISCH.md) §5) lets a player narrow a grant to chosen players, but the code only knows everyone (`PlayerHelpers = 'all'` in `src/modules/party/logic/universalPartyManager.ts`). Build the narrowing, or keep all-or-nothing and change the decision.
- Q43 **[user]** resuming sealed games: [STAMMTISCH](tasks/STAMMTISCH.md) §5 says a sealed match continues when the old host returns with its persisted state. The Spieltisch host saves it (`useRoomSession.ts`), but Werewolf and Imposter (`useSealedPartyGame`) store nothing, so a reload of the host page loses the match. Persist their state on the host, or accept the loss. Word Guess already does, for a reload only (`keep`, #1249).
- Q48 what a member of a party room can still do with a modified client (#1258). **Decided 2026-12-22 by [ADR-0017](adr/0017-signed-room-state.md); the party room is built, the free Spieltisch is not:** room state and presence are signed with the device's keys, a takeover counts only where the old host is no longer heard, and the free Spieltisch uses the same keys. Remove this entry when the last slice is merged.
- Q50 **[user]** games without secrets (Knister, Kniffel, Qwixx, GuessArt, Storyteller, Gartic Phone; `src/modules/room-game/roomPeer.ts`): their game messages only claim a sender. A member with a modified client can send a state as the host or a move as another player, without hosting the room. Left out of #1258. Resolve: sign them like the room state ([ADR-0017](adr/0017-signed-room-state.md)); or accept it.
- Q51 YouTube extraction in the Android app: yt-dlp bundle or NewPipeExtractor? **Decided by the agent (2026-12-27), to be confirmed by the maintainer:** yt-dlp through `youtubedl-android` (GPL-3.0, Maven Central). It updates itself without a new APK and is the server's engine; NewPipeExtractor is smaller, but only on JitPack. Price: about 15 MB per ABI, and the self-update takes yt-dlp from GitHub without a signature check, as the server does. [ANDROID-SONG-HOST §3](tasks/ANDROID-SONG-HOST.md#3-choices-taken)
- Q52 distribution of the Android app: **Decided by the agent (2026-12-27), to be confirmed by the maintainer:** APK from GitHub releases only, no Google Play. Song downloads from YouTube and the yt-dlp self-update break Play's rules; a Play version would need a build without them. [ANDROID-SONG-HOST §3](tasks/ANDROID-SONG-HOST.md#3-choices-taken)

## Resolved 2026-12-22

- One way to connect phones to Melodiq (#1268) → decided by the agent along the direction the maintainer gave on the issue: "Connect phones" opens the device's party room and shows its invite; Melodiq has no code of its own any more. The direct tracker link stays as fallback, so Q26 below still holds: before "Connect phones" Melodiq contacts no party service. [webrtc-signaling](tech/webrtc-signaling.md#one-party-code-647-1268).
- Q49 Melodiq after a handover: did the previous host keep hosting the same room code (#1241)? → decided by the agent, not by the maintainer: the task for #1241 told it to decide by best practice instead of asking, so the maintainer can revisit this. Decided after the review of #1259: its page stops the mic manager while the party names another host (no phones, screens or phone queue requests) and says so; its audio and queue stay on screen. The new host's phone page offers to open the host page. [HOST-STATE-MIRROR](tasks/HOST-STATE-MIRROR.md)
- Q46 sealed room games trusted the sender (#1228) → decided by the maintainer: accept the limit in #1216, close it here. A view is sealed only for the device known for that player, and an action or help grant counts only in a box from it. [sync-protocol](tech/sync-protocol.md), [ADR-0015 §5](adr/0015-two-host-devices.md#5-a-device-is-known-by-its-key)
- Q47 remember device keys of a Stammtisch across days → decided with #1228: a device that saved the Stammtisch keeps the members' keys for good (`src/modules/party/logic/partyDeviceKeys.ts`). A member with a new device is let in when the host allows it after comparing the device code.
- Q37 which running games survive a host change, and may a standby host hold a game's secrets (ADR-0015 open point 1, #1147) → decided by the agent on the maintainer's instruction (by best practice, 2026-12-22): every game on the shared room engine survives; Melodiq and Melodiq Notes restart in the lobby, and since #1241 a Melodiq phone that becomes host can take the queue over (the free Spieltisch goes on since #1214). One standby device, chosen by the host, gets the secrets of a sealed game, sealed for its device, in memory only; its owner could read them with developer tools (accepted, and said in the lobby). [HOST-STATE-MIRROR](tasks/HOST-STATE-MIRROR.md)
- Stammtisch slice 6 (#1162), decided by the agent on the maintainer's authorisation (accessibility first, reuse what exists):
  - **Card-game help:** a helper may see the helped hand, only after the helped player names them on their own device. Exactly **one** named person (never "everyone": others at the table are opponents), **per match** (not the room-wide `PartyPlayer.helpers` grant, which never shows cards), revocable with one tap, gone when the match ends. Watchers can be chosen too. The grant is public in the table state, and every move done for the player is announced to them. Markers alone are not enough: they only work if the helper sees the same element, and a sealed hand is never on the helper's screen.
  - **Larger type:** a **global** setting per device (the need does not start or end with a Stammtisch), as a **scale** of three steps (Standard, Large 115 %, Extra large 130 %) rather than one step: needs differ, and three named buttons stay easy to choose. Settings → General → Appearance.

## Resolved 2026-12-22

- Q25 copyright holder wording for own files → decided by best practice, as the maintainer delegated it (2026-12-22, #1173): `LocalGameGalaxy contributors`. The repository names no legal person and none is invented; the copyright owner can replace the line with their legal name. Brand and icon images stay under the default annotation (own work, not separately confirmed). [dependencies](tech/dependencies.md)
- One place for game strings (GAME-CATALOG-RESTRUCTURE 6.2, #1161) → decided by the implementing agent on the maintainer's authorisation (option B): all strings in `public/locales`, the five per-game bundles are gone. [ADR-0011 item 8](adr/0011-one-game-catalogue.md#decision), [i18n-strategy](tech/i18n-strategy.md)
- Q35 app over `http://<LAN-IP>` for guests without internet (#1149) → no, decided by the agent on the maintainer's authorisation, together with #1167 (the companion server does not serve the web app) and #1168 (no WebRTC bridge for a game view in the Linux app). Such a page has no WebCrypto, so it cannot join an encrypted room; an app that was opened once already works offline. [ADR-0016](adr/0016-one-web-origin.md)

## Resolved 2026-12-22

- Q29 Melodiq session and the global header (#1174; decided by the agent, delegated by the maintainer) → the session renders **below** the header, no second exception in AGENTS.md §4. The header names the song and its arrow (also Android back) minimises; the stage's own chevron is gone. The score board and the other session screens stay below the header too. The TV screen route (`/games/melodiq/tv?role=screen`) has no header and keeps the whole screen: it is an output screen, nobody operates it. Reasons: the header rule already covers running games, the exception would have duplicated back and title in the stage, and the cost is one header height (44 px in phone landscape). [melodiq-architecture §2](tech/melodiq-architecture.md).
- Q36 game-rule questions from the logic audit (17 items, #1175) → decided by the agent working on #1175 by best practice, as delegated by the maintainer; decision and reason per item: [ISSUE-1175](tasks/ISSUE-1175-game-rule-decisions.md#decisions). Kept rules are listed in the owning docs ([game-catalog §6](tech/game-catalog.md#6-decided-rules)).
- Q44 may `src/modules` use the shared UI primitives? (#1046, decided by the agent with the maintainer's authorisation) → yes, by allow-listing leaf files: `ConfirmDialog`, `DialogTitleBar`, `EmptyState` and `LoadingState` are import targets for every layer (`LEAF_UI_PRIMITIVES` in `scripts/lib/layer-rules.mjs`), and rule 14 fails when one of them imports more than react, MUI, react-i18next, `src/lib` or another of them. Rejected: a new `src/ui/` layer (about 60 import sites move for the same guarantee) and keeping module copies (drift). Add a primitive to the list only when a lower layer needs it. [architecture §3](tech/architecture.md)
- Q45 one toast API: where does it live, and is the persistent tabletop notice part of it? (#1048, decided by the agent with the maintainer's authorisation) → `useNotify()` and its context are a leaf file in `src/hooks/` (below `modules`, so no layer exception); the provider with the MUI UI is `src/components/feedback/NotificationProvider.tsx`, mounted once in `main.tsx`. The tabletop `NoticeShell` stays separate: it has actions, stays until answered and follows game state, so it must neither queue behind nor be pushed out by toasts. One duration (5 s, 2 s while others wait; since #1498 `untilClosed` for a warning that must not be missed) and one position (top centre, where four of the five old toasts were). [architecture §3](tech/architecture.md)
- Melodiq over the party room's direct connection (#1143, ADR-0014 open point 4) → decided by the agent on the maintainer's instruction: phones send pitch data, not audio, as text messages over the star; the listener stays as it is and no second peer connection is opened (the extra hop costs 0.3 ms round trip on one machine); the tracker stays as fallback. [tasks/MELODIQ-ON-THE-STAR.md](tasks/MELODIQ-ON-THE-STAR.md). This extends Q26 below: the Melodiq room transport now runs over either connection.

## Resolved 2026-12-15

- Q28 Melodiq TV paths → maintainer decision (2026-12-15): Melodiq keeps one TV path, the network screen (`/games/melodiq/tv?role=screen`, WebRTC, #915/#916). The popup TV window (BroadcastChannel `melodiq_tv_control`) and the Cast/Presentation API path are removed; phones, TV and mirror render from one host state stream (`logic/hostStateStream.ts`). Plan: [melodiq-simplify-tv-and-state](tasks/melodiq-simplify-tv-and-state.md). This narrows Q4 and Q27 below; Q26 (room transport over WebRTC) is unaffected.

## Resolved 2026-12-22

- Word Guess group mode in the party room (catalogue step 4.3, #1158) → decided under the maintainer's delegation: **built** as a race on one shared word. (1) Wanted: it was the only word game of the hub without a room mode, and the sealed room-game pattern already covers it. (2) One word per round for everyone, drawn in the host's language; fewest guesses wins, then time on the host's clock; separate words would not be comparable. (3) Room rounds count for neither the daily streak nor the statistics or history: the word is not the daily one, and a race is a different game; only a per-room win count is kept. (4) The word is hidden: `useSealedPartyGame`, so phones get no word and no other player's letters before the round ends. [game catalog](tech/game-catalog.md)

## Resolved 2026-12-11

- Q27 Melodiq TV mode mini player → maintainer decision: implement it on the TV receiver. `PAUSE` / `RESUME` / `NEXT` are typed in `logic/tvCommands.ts` and handled by `useTVReceiver` (2026-12-15: they now reach only the network screen, see above): [melodiq-architecture §2.3](tech/melodiq-architecture.md#23-network--synchronization), [§2.15](tech/melodiq-architecture.md#215-phone-remote-commands-room-events).

## Resolved 2026-11-22

- Q26 Melodiq live sync (GAME-CATALOG-RESTRUCTURE 6.1) → maintainer decision (2026-11-22, option 2): a `RoomTransport` over Melodiq's WebRTC connection, not MQTT. Standalone Melodiq has no party room key (ADR-0009) and must work offline over the local tracker. Done in #813 (steps 1-7): [melodiq-architecture §2.16](tech/melodiq-architecture.md#216-room-protocol-at-a-glance-813), [ADR-0011 item 7](adr/0011-one-game-catalogue.md).

## Resolved 2026-11-20

- Q23 Wordle's unregistered `i18n` bundle → maintainer decision (2026-11-20): deleted, like Sudoku's. `src/games/wordle/i18n/index.ts` and its re-export are gone; ten keys the code calls via `t()` but `public/locales` lacked (`not_in_dictionary`, `settings.dictionary_only` and `_hint`, `key_enter`, `key_delete`, `letter_state.*`) were added to both locale files (before, they fell back to the inline defaults or showed the key). [i18n-strategy](tech/i18n-strategy.md)
- Q22 tabletop drag p95 at 800 widgets → maintainer measured it on a real mid-range phone (2026-11-20) and found it fast enough (p95 at or below 16 ms; exact figure not recorded). The DOM renderer stays; the Canvas renderer of TTS plan D5 is not needed. [tabletop-engine, Performance](tech/tabletop-engine.md#performance-684)

## Resolved 2026-11-17

- Q24 scripted card games sent all hands to every device → maintainer decision (2026-11-17): seal hands per seat. The host keeps the state and sends each seat only `script.view(state, seat)`, sealed with the seat's key (`PrivateHandChannel`); `moveAllowed` for single-card picks runs on the host (`hints`). [scripted card games](tech/tabletop-scripted-games.md)

## Resolved 2026-11-15

- Q22 deleting a saved tabletop game → maintainer decision (2026-11-15): a dedicated API key flag `allowTabletopGameDeletion`; keys from older configs get their `allowSongDeletion` value on load, so nothing changes for existing installs. [server-security](tech/server-security.md)
- Q7 scaffolder → aligned with the existing pattern instead of adopting manifests: `scripts/scaffold-game.mjs` now generates `logic/` + test, `hooks/use<Game>State.ts`, a registered `STORAGE_KEYS` entry, locale keys and a `definitions` entry in `gameRegistry.tsx` (the old registry patch no longer matched the file). [scripts/README](../scripts/README.md)
- Q5 root `config.example.json` → maintainer decision (2026-11-15): deleted; README step 2 copies `server/config.example.json`. [secrets-management](tech/secrets-management.md)
- Q6 dead `imposter.json` locale files → maintainer decision (2026-11-15): deleted. They held a legacy word/hint list (1066 keys per language) superseded by `src/games/imposter/logic/wordPairs_{de,en}.ts`; none of the keys is referenced.
- Q13 ADR-0004 vs. separation stack → maintainer decision (2026-11-15, "whichever is more stable"): the running stack is documented. [ADR-0006](adr/0006-audio-separator-onnx-whisper-alignment.md) supersedes ADR-0004 (`audio-separator[cpu]` + `UVR-MDX-NET-Inst_HQ_3.onnx`, `whisper-timestamped`, CPU PyTorch kept for Whisper); the Demucs → ONNX rationale is marked **Unverified:** there.
- Q4 Melodiq inline `BroadcastChannel` → maintainer decision (2026-11-15): migrate. settings (`melodiq_settings_sync`) and queue sync (`melodiq_queue_channel`) use `useMultiChannelSync` with the `selfEcho: false` option; the TV control channel `melodiq_tv_control` and the session-end publish were removed with the popup TV window (2026-12-15). [sync-protocol §3](tech/sync-protocol.md#3-multi-channel-sync-usemultichannelsynct)

## Resolved 2026-11-08

- Q15 VirtualTabletop routines on import → maintainer decision (by best practice, 2026-11-08): routines stay the canonical executable model and gain triggers, conditions and new ops; VTT/PCIO trivial subsets and straight-line TTS Lua idioms are translated into them, the rest is listed in an import report; a host-only sandboxed Lua runtime follows behind a flag. [ADR-0005](adr/0005-tabletop-scripting-for-imported-games.md), [TTS compatibility plan](reports/2026-11-08-tts-compatibility-plan.md) slices 7–9. Part 1 (routines++, VTT/PCIO trivial subset, starters as routines) done in #694.

## Resolved 2026-10-27

Decisions in [2026-10-27 maintainer decisions](reports/2026-10-27-maintainer-decisions.md); implementation follows in each issue.

- Q16 tabletop hidden-zone leaks (#551) → close the UI leaks **and** redact hidden widgets per seat on the host.
- Q17 Docker Hub namespace → the account owns `nexumia`; `nexumia/melodiq-server` is no longer published from 1.2.0 (`docker-publish.yml`).
- Q19 local tabletop templates (#547) → a separate store keyed by game id, with "reset to original".
- Q18 reversed by #568 → the song folder is the only store for Melodiq and Melodiq Notes: scores, `<score>.marks.json` and Notes recordings live in it, `song.json` replaces `piece.json` (title, artist, score labels) and gives a song without `.txt` a stable id. `/api/notes/pieces…`, `/notes/media` and the deprecated `/api/songs/:id/scores` routes are replaced by song-folder routes (no aliases); the old Notes library moves into song folders once (non-destructive, marker file). [song-pipeline §4](tech/song-pipeline.md#4-sheet-music-for-melodiq-notes)

## Resolved 2026-10-26

- Q21 third-party Workshop fixture (#586) → maintainer decision: the Tabletop Simulator Workshop import stays; games from the Workshop or other outside sources are loaded at runtime and never stored in the repository. `src/games/tabletop/tabletopsimulator/2500271578.{json,png}` removed; `ttsParser.test.ts` and `steamWorkshopApi.test.ts` use a small hand-made save. `logic/gameValidator.ts` lost the migrations written for that one game (image hashes, hex back URL, board size, snap offsets, scaling); hex shape now follows only the clip path or the 210×182 size.
- Q20 learn mode and latency calibration with pults (#573, #546) → maintainer decision: practising (learn mode, which waits) is for one player alone — the toggle is off with two or more players and a second player switches to practice; a single pult player is waited for until the pult's judgement arrives. Latency is calibrated by best practice: tap-along to clicks per input source (screen/keys, MIDI, microphone), on the stage and on each pult; network jitter only affects the clock sync, judging happens on the device. [sync-protocol §3](tech/sync-protocol.md#3-multi-channel-sync-usemultichannelsynct)
- Q11 ONNX model tracked in git → `server/models/` untracked (it is already in `.gitignore`; `audio-separator` downloads the model into `MODELS_DIR` on first use). `server/.vapid_keys.json` (unused by any code) and the generated `dev-dist/` untracked too.

## Resolved 2026-10-25

- Q18 one storage place for Melodiq Notes sheet music (#534, #486) → _reversed 2026-10-27 by #568 (see above)_; maintainer decision then: (a) and (b) yes — the Notes library is the only score store; a piece links a Melodiq song with `songId` and plays with its mix, bar marks live in the piece; song-folder scores are imported once on startup (non-destructive, marker file). (c) `POST`/`DELETE /api/songs/:id/scores` answer `410`; reads and marks routes stay as deprecated aliases of the linked pieces. [song-pipeline §4](tech/song-pipeline.md#4-sheet-music-for-melodiq-notes)

## Resolved 2026-10-18

- Q15 issues #353–#361 vs branch state → #384 merged; #353, #354, #355, #357, #358 closed, specs moved to [archive/issue-specs](archive/index.md). Open: #356, #359, #360 ([tasks](tasks/index.md)); #361 closed 2026-10-21.

- Q0 unauthenticated tabletop routes / master token in media URLs → fixed in PR #394: auth on all tabletop routes, management rights for directory changes, caller token in `/raw` and `/api/songs` URLs. [server-security](tech/server-security.md)
- Q1 release job called a removed `npm run package` → fixed in PR #394: esbuild bundle + `@yao-pkg/pkg` Node 24 binaries. [deployment §4c](tech/deployment.md#4c-standalone-binaries)

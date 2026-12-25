---
type: Task
title: 'Melodiq: one TV path (network screen) and one host state stream'
description: 'Plan for the maintainer decision of 2026-12-15: remove the popup TV window and the Cast/Presentation API path, keep only the network screen (`?role=screen`), make every display render from one host state stream, then merge thin hooks. Independent PRs in dependency order.'
tags: [melodiq, tv, network-screen, sync, refactor, plan]
status: stable
generated:
  at: 2026-12-15T12:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-21T00:00:00Z
  method: 'Progress table (§4) checked against git log and the file tree on main fec0217; line references in the open sections were not re-checked. Original check of 2026-12-15: Every file, symbol and line range below checked with grep / sed on origin/main 53fb7f1 (hooks/useTVMode.ts, hooks/useTVReceiver.ts, hooks/useTvScreen*.ts, logic/tvMediaTransfer.ts, logic/syncChannels.ts, logic/hostStateStream.ts, hooks/usePlaybackReporting.ts, hooks/useHostGameUpdate.ts, hooks/usePhoneClientMessages.ts, gameplay/hooks/usePassiveSync.ts, gameplay/hooks/useSessionEnd.ts, components/TVModeButton.tsx, MelodiqTV.tsx). Line numbers drift: re-grep before editing.'
sources:
  - 'src/games/melodiq/hooks/useTVMode.ts'
  - 'src/games/melodiq/hooks/useTVReceiver.ts'
  - 'src/games/melodiq/logic/hostStateStream.ts'
  - 'src/games/melodiq/hooks/usePlaybackReporting.ts'
---

# Melodiq: one TV path and one host state stream

Paths are relative to `src/games/melodiq/` unless they start with `src/`. Architecture: [melodiq-architecture §2.3](../tech/melodiq-architecture.md#23-network--synchronization), wire protocol: [sync-protocol §4.3](../tech/sync-protocol.md#43-tv-control-melodiq_tv_control--presentation-api--network-screen).

## 1. Decision (maintainer, 2026-12-15)

Melodiq keeps exactly **one** TV path: the network screen. A TV opens `/games/melodiq/tv?role=screen&party=…` (`logic/tvScreen.ts`, `buildMelodiqScreenRoute`), joins the party over WebRTC (#915/#916) and gets local media as base64 chunks (`hooks/useTvScreenMedia.ts`). Removed: the popup TV window (BroadcastChannel `melodiq_tv_control`) and the Cast path (`PresentationRequest` / `PresentationConnection`). Then phones, TV and mirror render from one host state stream (`logic/hostStateStream.ts`), and thin hooks are merged by responsibility.

## 2. Facts that shape the plan

- **The `MelodiqTV` route stays.** `definition.tsx:39` registers `/games/melodiq/tv`; the network screen _is_ that route with `role=screen` (`parseMelodiqScreenRoute`, `logic/tvScreen.ts:73`). Only its popup/cast receiving code goes.
- **`logic/tvMediaTransfer.ts` cannot be deleted.** `TvMediaSender` / `TvMediaAssembler` also carry the network screen's media (`hooks/useTvScreenMedia.ts:12`, `hooks/useTVReceiver.ts:93`, `logic/tvScreen.test.ts:11`). Only the cast sender in `useTVMode.ts` (`mediaSenderRef`, L76) and the binary `PresentationConnection` branch go.
- **`useTVMode.ts` fans out to three transports** (`fanOut`, L152-165): `publishLocal` (popup window), `sendToScreens`, the presentation connection. After PR 1 + PR 2b only `sendToScreens` remains.
- **`TV_CONTROL_SYNC` has two other users:** `hooks/SettingsContext.tsx:25-33` (also syncs settings between two host tabs) and `gameplay/hooks/useSessionEnd.ts:43-47,112-113` (the TV session tells `useTVReceiver` in the _same tab_ that the song ended; a network screen forwards it to the host, `useTVReceiver.ts:127-131,212-214`).
- **The popup TV shares the host's storage today**, and the TV code still assumes it: `useTVReceiver.ts:65-86,95-119` reads and writes `MELODIQ_PARTY_ID`, `MELODIQ_HOST_BASE_URL`, `MELODIQ_TRACKER_URLS`; `gameplay/ScoreBoardQrCode.tsx:28-44` reads them for the join QR; `hooks/TvQueueProvider.tsx:13` runs the host queue (`useHostQueueValue`, host storage + `QUEUE_SYNC`) and only overlays the sent queue; `gameplay/hooks/helperServer.ts` reads `HELPER_URL` / `HELPER_TOKEN` for `useMediaLoaders` / `useVideoSource`. A remote screen sees its own (empty or stale) storage; a same-device screen window shares the host's storage and could write into it.
- **Two host publishers, two receivers.** Host: the scoring loop's `onPlaybackUpdate` goes to `usePlaybackReporting` (`hooks/usePlaybackReporting.ts:70-111`: adds `isFinished`, `isPausedForScore`, `activeSong`, `youTubeConsent`, sends stop states L54-65) and then to `useHostGameUpdate` (`hooks/useHostGameUpdate.ts`, throttle + delta, `MelodiqGame.tsx:123`). Receivers: `useTVReceiver.ts:199-209` (event + `shouldRenderTvState`) and `hooks/usePhoneClientMessages.ts:70-114` (own `isSessionPlaying` / `activeSongId`, event, session sync). `gameplay/hooks/usePassiveSync.ts` consumes `TV_GAME_STATE_EVENT` for both. sync-protocol §4.3 names `usePlaybackReporting` as the `GAME_STATE` source while melodiq-architecture §2.9 says `useHostGameUpdate` is the only publisher: both are half right.
- Dead already: `PLAYBACK_STARTED` (`hooks/useMelodiqGlobalEvents.tsx:114-116`, nobody sends it); the `'TV-MODE'` party sentinel (`useTVMode.ts:68`, `useTVReceiver.ts:82,98,113`, `ScoreBoardQrCode.tsx:30,33`, nobody writes it).
- Stays: `src/components/common/ShowOnTvDialog.tsx` and `src/lib/secondScreen.ts` (shared with tabletop). Their `cast` / `window` options only _open the screen URL_; the opened page joins as a network screen. "Open window" there replaces the popup for one-machine setups.

## 3. Compatibility with the #1025 bugfix (lands before PR 1)

Issue #1025 (phone pauses host playback; phone shows no cover) is fixed in a separate PR first: phone `play` / `pause` become idempotent in `hooks/useHostPlaybackCommands.ts` (today all map to `togglePlay()`), the phone stops choosing from its stale state (`components/PlaybackManager.tsx:103-107`), cover URLs reach the phone. Every PR below rebases on it and must keep: explicit `play` / `pause` (never a toggle derived from the phone's `isSessionPlaying`), and whatever cover field the fix adds to `songInfo` / the state stream. PR 3b touches the same lines: re-read them after #1025 merges.

## 4. PRs in dependency order

### Progress

| PR  | State | Commit or issue |
| --- | ----- | --------------- |
| 1   | done  | `534d9384`      |
| 2a  | done  | `c3f20273`      |
| 2b  | done  | `6c18dc71`      |
| 3a  | done  | `96220044`      |
| 3b  | done  | #1153, #1154    |
| 4a  | done  | #1155           |
| 4b  | done  | #1156           |
| 4c  | done  | #1157           |

The sections of merged PRs are kept as written: their file and line references describe the code before the change (for example `hooks/usePresentationAvailability.ts` is deleted and `hooks/useHostGameUpdate.ts` became `hooks/useHostStateStream.ts`).

Each PR: Conventional Commit, `changelog.d` fragment where user-visible, `docs/log.d` fragment for doc changes, gates per AGENTS.md §8 plus `npm run check:deadcode` (code is removed in every PR).

### PR 1 — remove the Cast / Presentation API path

- Branch `refactor/melodiq-remove-cast-path`; title `refactor(melodiq): remove the Presentation API cast path`; model **sonnet**; depends on #1025 only.
- Files:
  - `hooks/useTVMode.ts` L4, L6-7, L46-49 (`usePresentationAvailability`), L75-76, L126-130 (`MEDIA_ACK` of the cast sender; screens ack in `useTvScreenClients.ts:96-99`), L156-162 (presentation part of `fanOut`), L197-251 (`setupPresentationConnection`, `startPresentation`), L290-301 (cast media in `playSongOnTV`, keep `sendSongMediaToScreens` and `withAbsoluteMediaUrls`), L339-343, return L350/L353; drop the `onCastFailed` parameter (L40-45).
  - Delete `hooks/usePresentationAvailability.ts`, `hooks/presentationTypes.ts`.
  - `hooks/useTVReceiver.ts` L3-7 (presentation types), L221-250 (receiver connection list).
  - `gameplay/hooks/useSessionEnd.ts` L4, L115-133 (`SONG_ENDED` over presentation connections).
  - `types.ts` L124-146 (`PresentationConnection`, `PresentationConnectionList`, `PresentationReceiver`, `NavigatorWithPresentation`).
  - `components/TVModeButton.tsx` L14-15, L18, L23, L25, L33, L35, L53-56, L73-74, L82-84, L93, L99-106 (cast item; icon becomes `TvIcon` / connected badge).
  - `hooks/useMelodiqHeader.tsx` L31, L33, L45, L47, L63, L72, L111, L113, L118 (`isPresentationAvailable`, `startPresentation`).
  - `MelodiqGame.tsx` L54, L56, L62-64 (`onCastFailed` → `secondScreen.castFailed`; the key stays, `ShowOnTvDialog` uses it), L104, L106.
  - `logic/tvMediaTransfer.ts` L1-6 header only (no more "binary over the PresentationConnection"). Do **not** rename the file here.
  - `i18n/index.ts`: remove `tv_menu.connect`, `tv_menu.cast` (en L321/L323, de L751/L753).
- Tests: `logic/tvMediaTransfer.test.ts`, `logic/tvScreen.test.ts`, `logic/tvCommands.test.ts` stay green unchanged; no new logic.
- Docs: melodiq-architecture §1 item 2 (L28), §2.3 (L57, `MEDIA_*` row L67-68 → network screen only); sync-protocol §4.3 heading and first paragraph; game-catalog L98; `src/games/melodiq/README.md`.
- Risks: knip may report `canTryPresentation` (`src/lib/secondScreen.ts:42`) as test-only export once Melodiq stops importing it: keep it exported only if `check:deadcode` stays green, else make it module-local. `deadcode-baselines.json` entry `types:…/logic/tvMediaTransfer.ts` may drop: lower with `-- --update`.

### PR 2a — the TV screen owns its state (no host storage)

- Branch `refactor/melodiq-tv-screen-state`; title `refactor(melodiq): give the TV screen its state from the host, not from storage`; model **opus**; depends on PR 1.
- What the screen must receive instead of reading the host's storage:
  - party id, tracker URLs, base URL: from the route (`parseMelodiqScreenRoute`) and `HOST_SESSION_INFO` only. `useTVReceiver.ts` L65-86 and L95-109 stop reading/writing `STORAGE_KEYS.MELODIQ_*`; delete the `storage` listener L111-119.
  - join QR: `gameplay/ScoreBoardQrCode.tsx` L28-44 takes `baseUrl` and trackers as props / from `useWebRTC()` (MelodiqTV passes `sessionInfo`), storage only on the host.
  - queue: `hooks/TvQueueProvider.tsx` becomes read-only: `queue` = the `QUEUE_UPDATE` mirror (empty until it arrives), mutations no-ops, no `useHostQueueValue` (no host storage, no `QUEUE_SYNC` writes).
  - settings: already `SETTINGS_UPDATE` (`loadTvSettings` snapshot on `TV_READY`, changes via `COMPANION_SETTINGS_EVENT`, `useTVMode.ts:122,169-173`); the screen only applies them (`applyRemoteSettings`, never persisted). Keep.
  - companion URL/token: `PLAY_SONG` carries absolute media URLs with the token (`withAbsoluteMediaUrls`). **Unverified:** whether `useMediaLoaders` / `useVideoSource` still resolve anything through `gameplay/hooks/helperServer.ts` for absolute URLs; check and, if so, skip that on the screen.
  - remove the `'TV-MODE'` sentinel checks (list in §2).
- Tests: new pure helper for the screen's session info (route + `HOST_SESSION_INFO` merge) in `logic/tvScreen.ts` with cases in `logic/tvScreen.test.ts`; a read-only queue value test if the provider gets a pure helper (`hooks/queueContext.ts`).
- Docs: melodiq-architecture §2.13 (L177, `TvQueueProvider`), sync-protocol §4.3 `QUEUE_UPDATE` paragraph, storage table §6 if keys lose the TV as writer.
- Risks: same-device screen window (ShowOnTvDialog "Open window") shares origin storage with the host; after this PR it must not write any host key. `ScoreBoardQrCode` is also rendered on the host (`components/DownloadWaitScreen.tsx:67`): keep its host behaviour.

### PR 2b — remove the popup TV window and the `melodiq_tv_control` channel

- Branch `refactor/melodiq-remove-tv-window`; title `refactor(melodiq): drop the popup TV window and its BroadcastChannel`; model **sonnet** (design fixed here); depends on PR 2a.
- Files:
  - `hooks/useTVMode.ts`: L9-10, L47 (`isLocalTvConnected`; `isTVConnected` = screens only), L77-84 (window ref + poll), L138-148 (`publishLocal`, `PING`), `fanOut` → `sendToScreens`, L253-288 (`openTVWindow`), L330-337, the `fromScreen` flag of `handleMessage` (L116-124), return value.
  - `hooks/useTVReceiver.ts`: L11-12, L121-132 (`isScreenPage`, local channel), L210-215 (`PING`/`PONG`; `SONG_ENDED` now via registry), L219 (`TV_READY` on the channel). The screen link (`useTvScreenLink`) is the only transport.
  - In-tab song end: add `registerTvSongEnded` / `callTvSongEnded` to `logic/playbackActions.ts` (next to `registerTvPlaybackCommand`, L99-100); `useSessionEnd.ts` L10, L43-47, L112-113 calls it; `useTVReceiver` registers the handler that sends `SONG_ENDED` to the host.
  - `hooks/SettingsContext.tsx` L3, L24-33: own channel `SETTINGS_SYNC` (`{ broadcastPrefix: 'melodiq_settings', channelId: 'sync' }`) in `logic/syncChannels.ts`, which loses `TV_CONTROL_SYNC` (L10-11); `TvControlMessage` stays (screen wire type). Update `logic/syncChannels.test.ts`.
  - `MelodiqTV.tsx` L36-42, L140-146: without `role=screen` the page only explains how to connect (no channel to wait on).
  - `components/TVModeButton.tsx` (`open_window` item, `OpenInNewIcon`, tooltip/aria → `tv_menu.show_on_tv` / `tv_menu.connected`), `hooks/useMelodiqHeader.tsx` (`openTVWindow` L32, L46, L62, L71, L112), `MelodiqGame.tsx` L55, L105.
  - `hooks/useMelodiqGlobalEvents.tsx` L114-116 (dead `PLAYBACK_STARTED`).
  - `i18n/index.ts`: remove `tv_menu.open_window_tooltip`, `tv_menu.open_window` (en L322/L324, de L752/L754).
- Tests: `logic/playbackActions.test.ts` (new registry), `logic/syncChannels.test.ts`.
- Docs: melodiq-architecture §2.3 message table (`PING`/`PONG` row, "Settings changes skip the local window"), §2.15 L219, §2.16 L241, §4 rule 2; sync-protocol §1 row "TV control" (L32) and §4.3; game-catalog L88/L96; `src/games/melodiq/README.md`; open-questions Q4 note.
- Risks: **offline-first** — the popup worked without a tracker; a same-device screen needs the party's signaling (local tracker or LAN host). Say so in the changelog fragment. Settings sync between two _host_ tabs keeps working only through `SETTINGS_SYNC`. `PONG` stays accepted in `useTvScreenClients.ts:19` (`READY_TYPES`) until no old screen build is around; drop it later.

### PR 3a — one host state publisher

- Branch `refactor/melodiq-host-state-publisher`; title `refactor(melodiq): build and send the host game state in one place`; model **opus**; depends on PR 2b.
- Replace: `usePlaybackReporting.ts` L40-65 and L76-90 (state assembly, stop states) + `hooks/useHostGameUpdate.ts` → one `hooks/useHostStateStream.ts`; the pure assembly `buildHostState(report, song, flags, youTubeConsent)` and the stop state move to `logic/hostStateStream.ts`. `usePlaybackReporting` keeps only the UI `playbackState` (L93-101) and the saved position (L103-109). Wiring: `components/PlaybackManager.tsx` L80-84, `MelodiqGame.tsx` L123, L183; comment in `hooks/useTvScreenClients.ts:21`.
- Tests: `logic/hostStateStream.test.ts` (assembly, flags, stop state, consent).
- Docs: melodiq-architecture §2.9 L137 and §4 rule 2 (name `logic/hostStateStream.ts` as the only place to add a field); sync-protocol §4.3 `GAME_STATE` paragraph.
- Risks: keep TV ~30/s and phones ~20/s (`TV_STATE_INTERVAL_MS`, `PHONE_STATE_INTERVAL_MS`) and the 2 s keyframe. **Unverified:** whether `manager.broadcast` of `game_state_update` also reaches screen peers (double traffic); check `isScreenPeer` filtering and skip screens there.

### PR 3b — one receiver for phone, TV and mirror (done: #1153, #1154)

Built as `createHostStateReceiver` plus `hooks/useHostStateReceiver.ts`; the text below is the original plan.

- Branch `refactor/melodiq-host-state-receiver`; title `refactor(melodiq): render phones, TV and mirror from one host state receiver`; model **opus**; depends on PR 3a and #1025.
- Replace: a pure `createHostStateReceiver()` in `logic/hostStateStream.ts` (wraps `shouldRenderTvState`, derives `isPlaying` / `activeSongId` changes) and one hook using it, called by `useTVReceiver.ts` L199-209 and `usePhoneClientMessages.ts` L55-65, L70-92. The phone engine's own `isSessionPlaying` (`PhoneClientEngine.tsx` L86, L130, L137, L158; `phoneClientContext.ts` L12, L34; `components/PlaybackManager.tsx` L95-101; `hooks/usePhoneMicStreaming.ts` L14, L30, L47) becomes the receiver's value. `gameplay/hooks/usePassiveSync.ts` stays the single consumer of the fast path (`TV_GAME_STATE_EVENT`, L205-211).
- Tests: receiver cases in `logic/hostStateStream.test.ts` (first state, play/pause flip, song change, render gate); `gameplay/logic/passivePlayback` tests unchanged.
- Docs: melodiq-architecture §2.9, §2.10 (role), §2.15; sync-protocol §4.2.
- Risks: #1025 area (§3). Session sync on song change (`callClientSessionSync`, `usePhoneClientMessages.ts:108-114`) and the "do I sing" check (L73-79) must keep firing per state, not per render.

### PR 4a–4c — merge thin hooks by responsibility (after PR 3b)

All **sonnet**, mechanical (move + re-export removal, no behaviour change). Each < 15 files; `.tsx` results must stay ≤ 250 lines (`check:budget`); update `check:duplicates` if a merge exposes clones; lower `lint-warning-baselines.json` / `deadcode-baselines.json` with `-- --update` when a file disappears (`useStackedStage.ts` has a deadcode entry).

- **4a (done: #1155)** `refactor/melodiq-merge-tv-and-queue-hooks`, `refactor(melodiq): merge the TV and queue provider hooks`: `hooks/useTvQueueMirror.ts` and `hooks/useWindowEventForward.ts` (only user: `useTVMode`) into `hooks/useTVMode.ts`; `hooks/HostQueueProvider.tsx`, `hooks/TvQueueProvider.tsx`, `hooks/PhoneQueueProvider.tsx` into `hooks/useQueue.ts` → `hooks/QueueProvider.tsx`.
- **4b (done: #1156)** `refactor/melodiq-merge-host-room-hooks`, `refactor(melodiq): merge host room handler hooks`: `hooks/useHostPlaybackCommands.ts` into `hooks/useHostRemoteCommands.ts`; `hooks/useHostFeedback.ts` + `hooks/useHostSettingsRpc.ts` + `hooks/useHostLibrarySearch.ts` + `hooks/useHelperConfigBroadcast.ts` → `hooks/useHostRoomServices.ts` (their bridges `components/HostFeedbackBridge.tsx`, `components/HostSettingsRpcBridge.tsx`, `components/PhoneQueueBridge.tsx` collapse to one); `hooks/useGuardedDownloads.ts` into `hooks/useDownloads.ts`; `hooks/connectedSingerIds.ts`, `hooks/startingParticipants.ts` (no hooks) → `logic/`.
- **4c (done: #1157)** `refactor/melodiq-merge-session-hooks`, `refactor(melodiq): merge thin session hooks`: `gameplay/hooks/useAudioPositionTracking.ts` + `useAudioResumeOnSourceChange.ts` + `useSessionVolumeSync.ts` (only user: `useSessionAudioController.ts`) → `gameplay/hooks/useSessionAudioElement.ts`; `usePhoneScreen.ts` + `useStackedStage.ts` → `gameplay/hooks/useStageLayout.ts`; `useSessionResultsBroadcast.ts` + `useBroadcastSongInfo.ts` → `gameplay/hooks/useHostSessionBroadcasts.ts`; `gameplay/hooks/helperServer.ts` deleted in favour of `src/lib/companion/companionSettings.ts`: the new `getHelperBaseUrl()` (trailing slash stripped) and `getHelperToken`. `getHelperUrl()` keeps the slash, because the connection settings write and re-read the URL on every keystroke.
- Docs per PR: the hook names in melodiq-architecture §2.1-§2.3, §2.9, §2.13-§2.15 and `src/games/melodiq/README.md`.

## 5. Dead after the plan

- i18n (`i18n/index.ts`, de + en): `tv_menu.connect`, `tv_menu.cast` (PR 1); `tv_menu.open_window_tooltip`, `tv_menu.open_window` (PR 2b). Keep `tv_menu.tv_stuck`, `secondScreen.castFailed` (ShowOnTvDialog).
- Routes: none. `/games/melodiq/tv` stays for `role=screen`; the TV app pairing (`src/features/tv/logic/tvPairing.ts`) depends on it.
- Messages: `PING`/`PONG` on the channel, `MEDIA_*` over PresentationConnection, `PLAYBACK_STARTED`.
- Q27 stays done: the mini player's `PAUSE` / `RESUME` / `NEXT` (`logic/tvCommands.ts`) reach the network screen through `sendToScreens` (`useTVMode.ts:317-322` → `fanOut`); keep `logic/tvCommands.test.ts`.

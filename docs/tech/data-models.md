---
type: Reference
title: 'Core data models — where the real types live'
description: 'Map of the TypeScript types that define the registry, players, sync envelopes, songs, tabletop games, Werewolf, GuessArt, Storyteller, Gartic Phone, Imposter and push payloads, with short excerpts copied from the code. The code is authoritative; this page only tells you which file to open.'
tags: [types, data-models, typescript]
status: stable
generated:
  at: 2026-10-18T15:00:00+02:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-11-28T00:00:00Z
  method: 'excerpts copied from the listed files; export lists via grep'
sources:
  - 'src/lib/catalog/types.ts'
  - 'src/modules/player-management/types.ts'
  - 'src/modules/player-management/playerSeats.ts'
  - 'src/modules/sync/MqttMailboxService.ts'
  - 'src/games/*/types.ts, src/games/*/logic/types.ts'
---

# Core data models

Do **not** copy types from here into code — import them from the source file. Excerpts may lag behind; re-open the file before relying on a field.

## 1. Where to look

| Domain                    | File                                      | Main exports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Game catalogue            | `src/lib/catalog/types.ts`                | `CatalogEntry`, `GameDefinition`, `Mode`, `Listing`, `GameRouteDefinition`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Player lobby              | `src/modules/player-management/types.ts`  | `LobbyPlayerItem`, `UseLobbyPlayersOptions`, `UseLobbyPlayersResult`, `PlayerManagerCardProps`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| MQTT sync                 | `src/modules/sync/MqttMailboxService.ts`  | `MqttEnvelope<T>`, `MqttMailboxOptions`, `MessageListener<T>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Multi-channel sync        | `src/modules/sync/useMultiChannelSync.ts` | `UseMultiChannelSyncOptions<T>`, `UseMultiChannelSyncReturn<T>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| UltraStar song parsing    | `src/modules/music-score/ultrastar.ts`    | `UltraStarNote`, `UltraStarTrack`, `UltraStarSong`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Melodiq library / DB      | `src/games/melodiq/db.ts`                 | `Song`, `SongMeta`, `Score`, `Playlist`, `StoredDirectoryHandle`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Melodiq runtime / network | `src/games/melodiq/types.ts`              | `UserProfile`, `ActivePlayer`, `PassiveGameState`, `MelodiqParticipant`, `MelodiqNetworkMessage`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Tabletop                  | `src/games/tabletop/logic/types.ts`       | `WidgetType`, `TabletopWidget` (union of `CardWidget`, `DeckWidget`, …), `TabletopGameDefinition`, `HiddenZone`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Werewolf                  | `src/games/werewolf/logic/types.ts`       | `RoleDefinition`, `Role`, `Player`, `NightAction`, `GamePhase`, `GameState`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| GuessArt                  | `src/games/guessart/logic/types.ts`       | `GuessArtGameRecord`, `GuessArtRound`, `GameSnapshot`, `CategoryItem`, `WordItem`, `MasterCatalogue`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Storyteller               | `src/games/storyteller/types.ts`          | `StoryGameRecord`, `StoryEntry`, `StoryModifierSettings`, `StoryGameSnapshot`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Gartic Phone              | `src/games/garticphone/types.ts`          | `GarticPhase`, `GarticGameState`, `GarticAction`, `GarticBook`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Imposter                  | `src/games/imposter/logic/types.ts`       | `GamePhase`, `Player`, `Category`, `WordPair`, `GameState`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Whisperword               | `src/games/whisperword/logic/types.ts`    | `Role`, `WhisperwordPlayer`, `WhisperwordSettings`, `WhisperwordState`, `WhisperwordAction`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| TuneTrace                 | `src/games/tunetrace/logic/types.ts`      | `Song`, `Correction`, `Deck`, `DeckOffer`, `SongCard`, `AddedCard`, `Removal`, `RemovedCard`, `DeckAdditions`, `DeckChanges`, `OwnChanges`, `CreatedDeck`, `LoadedDeck`, `TextFile`, `DeckFile`, `CardLookup`, `Round`, `DatedSong`, `TimelineSide` (a player, or a team with its `members`), `TimelinePlayer`, `TimelineRules` and `TimelineTable` (`mode`: `versus` or `together`), `ChipTable`, `Veto`, `GapChoice` (a gap, or `late` when the time ran out), `TimelineGame` (`placing` → `vetoing`, only with chips and several players or teams → `revealed` → `finished`); `Pace` in `logic/pace.ts`, `TimelineOptions` in `logic/timelineOptions.ts`, `SavedTimeline` in `logic/savedTimeline.ts` |
| Push                      | `src/lib/push/pushTypes.ts`               | `NotificationMethod`, `PushNotificationPayload`, `NotifyPushRequest`, …                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Server config             | `server/src/core/types.ts`                | `ServerConfigData`, `ApiKey`, `GalaxyPlugin`, `ServerConfig`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## 2. Excerpts

### Game catalogue

```typescript
// src/lib/catalog/types.ts (ADR-0011)
export type Mode = 'solo' | 'pass_and_play' | 'party_room' | 'async';
export type EntryKind = 'game' | 'tool' | 'place';
export type Listing = 'hub' | 'starters' | 'cards' | 'dice' | 'trackers' | 'hidden';

export interface CatalogEntry {
  id: string;
  kind: EntryKind;
  area: AreaId;
  color?: PieceColor;
  titleKey: string;
  title: string;
  descKey: string;
  modes: readonly Mode[];
  listing: Listing;
  launch: { type: 'route'; route: string } | { type: 'tabletop' };
  party?: { gameType: PartyGameType; descKey?: string };
  /** A started, unfinished game on this device (`savedGame`); the hub then says "Continue". */
  hasSavedGame?: () => boolean;
}

export interface GameDefinition extends CatalogEntry {
  launch: { type: 'route'; route: string };
  route: string;
  icon: React.ReactNode;
  component: React.ReactNode;
  settings?: { sections: GameSettingsSectionDefinition[] };
  nestedRoutes?: GameRouteDefinition[];
  standaloneRoutes?: GameRouteDefinition[];
  /** Stays mounted (hidden) after the first visit; `KeepAliveGames`, `useRouteActive`. */
  keepAlive?: boolean;
}
```

### Sync envelope

```typescript
// src/modules/sync/mailboxEnvelope.ts
export interface MqttEnvelope<T> {
  version: number;
  channelId: string;
  senderClientId: string;
  timestamp: number;
  /** Counts the sender's messages on this channel; missing on retained states (#2194). */
  number?: number;
  payload: T;
}
```

GuessArt's payload type, for example, is `GameSnapshot { game: GuessArtGameRecord; round: GuessArtRound | null; previousRound?: FinishedRound }`. A right guess moves the game to the next round at once, so `previousRound` carries the round before the current one once it is completed (`src/games/guessart/logic/previousRound.ts`, #1388), in every phase of the next round, because the broker keeps only the last state. It has no `canvasData`: `importSnapshot` completes the round in the local history and keeps the local drawing; a phone that never got the drawing shows the round without one. Older app versions neither send nor read the field. A phone that misses more than one whole round (possible from three players on) gets only the last of them. Player links leave the field out; the game's mailbox state brings it.

### UltraStar song

```typescript
// src/modules/music-score/ultrastar.ts (the parsed `.txt`; Melodiq sings it through ScoreSong, #604)
export interface UltraStarNote {
  type: string; // ':' normal, '*' golden, 'F' freestyle, 'R' rap, 'G' golden rap, '-' line break
  start: number; // beats after GAP at the header BPM; fractional after a `B` tempo change
  duration: number; // beats
  pitch: number; // MIDI number (0 for line breaks)
  text: string; // syllable
}
export interface UltraStarTrack {
  name: string;
  notes: UltraStarNote[];
}
export interface UltraStarSong {
  headers: Record<string, string>; // upper-cased #KEY: value
  notes: UltraStarNote[]; // @deprecated → tracks[0].notes
  tracks: UltraStarTrack[]; // duets have two; `P 3` lines are in both (#2686)
  bpm: number; // default 120
  gap: number; // ms, default 0
}
// src/modules/music-score/sungSong.ts — Melodiq's gameplay view of ScoreSong vocal parts
export interface SungSong {
  tracks: UltraStarTrack[]; // UltraStar grid, '-' line breaks
  bpm: number;
  gap: number; // ms
}
// src/games/melodiq/logic/songVocals.ts: SongVocals = SungSong + headers; Note / SongTrack aliases
```

### Tabletop

```typescript
// src/games/tabletop/logic/types.ts
export type WidgetType =
  | 'card'
  | 'deck'
  | 'holder'
  | 'token'
  | 'die'
  | 'counter'
  | 'seat'
  | 'bag'
  | 'label'
  | 'timer'
  | 'spinner';

export interface TabletopGameDefinition extends TabletopGameMetadata {
  version: string;
  minPlayers: number;
  maxPlayers: number;
  supportedModes: TabletopPlayMode[];
  table: TabletopTableConfig;
  widgets: Record<string, TabletopWidget>;
  assetFiles?: Record<string, string>;
  updatedAt?: number;
  ruleText?: string;
  hiddenZones?: Record<string, HiddenZone>;
  // logic/playerAreas.ts (#928): what the host gave the players, where their strip starts
  playerAreas?: { mode: 'off' | 'one' | 'two'; top: number };
}
// HiddenZone (#928): `playerArea?: 'public' | 'private'` marks a player area
```

### Werewolf

```typescript
// src/games/werewolf/logic/types.ts
export type RoleAlignment = 'VILLAGER' | 'WEREWOLF' | 'NEUTRAL';
export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  alignment: RoleAlignment;
  abilities: Ability[];
  isCustom?: boolean;
  narratorText?: string;
  inheritsFrom?: string;
}
export interface Player {
  id: PlayerId;
  name: string;
  role: Role | null;
  isAlive: boolean;
  needsToAct: boolean;
  powerState: PlayerPowerState;
}
```

### Player lobby

```typescript
// src/modules/player-management/types.ts
export interface LobbyPlayerItem {
  name: string;
  isRemote?: boolean;
  typed?: boolean; // a default name somebody typed: no placeholder
  id?: string; // player of a running game behind the entry; never stored
}
```

### Player seats (async games)

`src/modules/player-management/playerSeats.ts` says which device plays which player, derived only from the synced record and this device's id (`getDeviceId()` in `src/lib/deviceIdentity.ts`, key `STORAGE_KEYS.DEVICE_ID`):

```typescript
export interface PlayerSeat {
  deviceId: string | null; // null = invitation shared, not yet opened
  invitedAt?: string;
  joinedAt?: string;
  updatedAt: string; // newer seat wins in mergeSeatedPlayers
}
export type SeatStatus = 'local' | 'invited' | 'remote' | 'unknown'; // unknown = record without seats
```

Lifecycle: `seatAllOnDevice` (new game, all local) → `invitePlayer` (link/QR shared) → `takeSeat(…, { remote: true })` on the device that opens the link; `takeSeat(…, { remote: false })` takes a player back. `adoptLegacySeats` converts records from before seats. Device-bound wrappers (`seatNewGame`, `inviteSeat`, `joinSeat`, `joinSeatFromLink`, `reclaimSeat`, `refreshOwnSeats`, `mergeSnapshotPlayers`) live in `seatActions.ts`; `createSeatedAssignment` (`isLocal(game, id)`, the per-device lists only for records without seats) and the hook `useSeatUpkeep` (push registration, own channels, "joined" notice) are shared. **GuessArt** and **Storyteller** both use them; the share dialog shows each player as this device / invited / joined (`SeatStatusChip`). A seated player also carries the notification channels of its device (`PlayerChannels`: `ntfyTopic`, `relayUrl`, `notificationMethod`, and `webPush`, the device's Web Push subscription — see [sync-protocol §5](sync-protocol.md#5-web-push-and-ntfy)); they move with the seat when snapshots merge. `webPush` is never kept from the previous device: an invitation clears it, and a seat that arrives without one has none (#1784).

Host of a game over days: in GuessArt the device that plays the first player (`playerAssignment.isHost`) shares links and moves turns, so that player's own turn is not handed over (`canToggleTurn` in `useGuessArtTurnSeat`, #2463). Older app versions offered it and left games without a host: while the first seat is an open invitation, the device whose own players are not `isRemote` counts as the host and takes the seat back with "play here". Storyteller has no host; every device can take the current turn.

Changing players of a stored game (#1302): pass the change, never a finished list. `updateGameDetails(id, { players })` of both engines takes a `PlayerChange`: new names by player id, or a function such as `(players) => inviteSeat(players, id)` that gets the players as stored. `applyPlayerChange` runs inside the write transaction, so a list built from an older copy on the screen cannot undo a seat taken meanwhile. A change without effect writes nothing and keeps `updatedAt`. `importSnapshot` decides inside the same kind of transaction whether the incoming state is newer, so a rename saved while it arrives is kept. Imports of one game run one after the other (`KeyedQueue`), and the first state of a game goes through the same comparison, so of two that arrive together the newer one stays (#1490). It returns `ahead` when the stored game knows more than the snapshot (`seatsAhead` for seats and this device's own channels, `unsentNames` for names typed here and not sent yet): the open game then publishes the stored state ([sync-protocol §3](sync-protocol.md#3-multi-channel-sync-usemultichannelsynct), #1381). `inviteSeat` leaves a player who already plays on another device seated; their link still moves them when it is opened elsewhere.

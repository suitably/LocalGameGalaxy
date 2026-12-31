---
type: Task
title: "Running games survive a host change: mirroring the host's state (#1147)"
description: "Design and decisions for ADR-0015 open point 1: which room games go on when the host changes, who gets a copy of the host's state, sizes per game, and what still restarts in the lobby."
tags: [party, host, handover, sealed, sync, spec]
status: stable
generated:
  at: 2026-12-22T00:30:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-22T00:00:00Z
  method: 'Read src/modules/room-game/**, src/modules/party/**, the game hooks named below and src/games/tabletop/hooks/useTabletopSync.ts. Sizes measured with a throw-away Vitest file (JSON length of dealt states). Unit tests in sealed/sealedHostChange.test.ts, useRoomReducer.hostChange.test.tsx, partyStandby.test.ts, hostHandover.manager.test.ts, roomSnapshot.test.ts, partyHostLoss.manager.test.ts. Imposter through a handover and a lost host over two real room listeners in headless Chromium (scripts/e2e/room-listener.mjs, scenarios 4 and 5); Gartic Phone with the host tab closed (four tabs of one browser over BroadcastChannel). No run on real devices.'
sources:
  - '../adr/0015-two-host-devices.md'
  - 'src/modules/room-game/sealed/sealedRoomPeer.ts'
  - 'src/modules/room-game/roomPeerRegistry.ts'
  - 'src/modules/room-game/roomSnapshot.ts'
---

# Running games survive a host change

Answers [ADR-0015](../adr/0015-two-host-devices.md) open point 1. Protocol reference: [sync-protocol](../tech/sync-protocol.md).

## Facts

- **Open-state games** (`useRoomReducer`): the host publishes its whole state to every guest after each action. So every guest already holds a complete copy; a mirror channel would send the same data twice. `resumeFrom` already continues from it, but only the dice games followed a host change while their page was open.
- **Sealed games** (`SealedRoomPeer`): guests hold only their own view. Without a mirror the game is gone with the host.
- `roomSnapshot.ts` stores a copy per room on the device (Stammtisch). It is complete for open-state games. It is not used for sealed games, because it would write secrets to disk.

Size of a dealt state in characters of JSON (12 players, or the most the game allows):

| Game                                 | Size                       | Kind                                     |
| ------------------------------------ | -------------------------- | ---------------------------------------- |
| Imposter                             | 640                        | sealed                                   |
| Werewolf                             | 2,100                      | sealed                                   |
| Scripted cards (8 games)             | 620 (Skat) to 1,350 (Golf) | sealed                                   |
| One drawing (GuessArt, Gartic Phone) | about 107,000              | open; synthetic: 30 strokes of 80 points |

The states change with each player action (seconds apart), not continuously. The star carries at most `MAX_CHUNKS` × 16,000 = 4,096,000 characters per message, about 38 such drawings. Gartic Phone's state only names its drawings (#1229, [sync-protocol](../tech/sync-protocol.md)), so it stays far below that limit.

## Decisions

Made by the agent on the maintainer's instruction (issue #1147, 2026-12-22).

| Question                             | Decision                                                                                                                                                                        | Reason                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Which games must survive?            | Every room game on the shared room engine: Knister, Kniffel, Qwixx, GuessArt, Storyteller, Gartic Phone, Imposter, Werewolf, Word Guess race, scripted cards                    | One engine, so the cost per game is small, and a lost evening's Werewolf is what the issue is about                                     |
| Which restart in the lobby?          | Melodiq, Melodiq Notes                                                                                                                                                          | Melodiq plays audio files from the host device; it carries the queue over only (below). The free Spieltisch goes on since #1214 (below) |
| May a standby host hold the secrets? | Yes, in memory only and never shown by the app, if the host chose it (see "Who can read the secrets")                                                                           | Without a copy the game is lost with the host                                                                                           |
| Who gets a mirror?                   | One device: the standby the host's player chose in the lobby (default: none), or the player the host hands the room to                                                          | Before the review of #1216 every device that announced a listener got one without the host agreeing                                     |
| How is it protected?                 | Sealed with the receiver's known device key (ECDH, AES-GCM), also over the star. The receiver accepts only what the host's known key opens. Without WebCrypto no mirror is sent | A mirror must never travel readable, nor go to or come from a device that only claims an id                                             |
| How often?                           | After each action, not debounced, before the views of that action                                                                                                               | The states are small; a debounce would lose up to 2 s of moves                                                                          |
| Own channel `mirror_<roomId>`?       | No: message kind `mirror` on the game's channel                                                                                                                                 | Same peer, key exchange and ordering; older clients ignore the kind                                                                     |
| Opt-in flag per game?                | No                                                                                                                                                                              | Every sealed game on the engine works the same way                                                                                      |

## Who can read the secrets

A deliberate trade-off, not a protection against a determined player:

- **The owner of the chosen standby device** can read the whole running game (every role, word and hand) with developer tools, from the moment the host chooses it. "Never shown" is about the app's screens only. The lobby says this before the host confirms the choice.
- **Whoever hosts** can do the same: the host's device always holds the whole state. This includes a new host after a handover or a takeover.
- **Any device in the room can claim the host role**: room messages are not signed, so a modified client can publish a state that names itself host. It does not get a running sealed game that way (the mirror goes only where the host's own device decided), but it can run the next one.
- A guest that sends `hello` with another player's id gets nothing it can open since #1228 ([ADR-0015 §5](../adr/0015-two-host-devices.md#5-a-device-is-known-by-its-key)).
- **Trust on first use:** a device is known by the first key heard for its player id. While a second key claims the same id, no mirror goes to or comes from that id, and the host is asked which device is the player.
- **Stammtisch:** members keep one player id that all members know. A device that saved the Stammtisch also keeps their keys (Q47, resolved with #1228), so nobody can pose as an absent member it has met.
- **Open-state games** (dice games, GuessArt, Storyteller, Gartic Phone) hold no secrets from the room's devices: everyone receives the whole state. **The new host's own copy becomes authoritative without any check**: a modified client that becomes host can change scores or drawings, as any host can.

## How it works

1. Each device has a lasting key pair (`sealed/deviceSealKey.ts`, IndexedDB, private key not extractable) and announces the public key with its signed presence ping ([ADR-0017](../adr/0017-signed-room-state.md)). The others keep the first key per player id (`partyDeviceKeys.ts`, session storage; for a saved Stammtisch local storage).
2. The host chooses the standby (`chooseStandby`). The choice stays on the host's device; the room is only told its result (`PartyRoomState.standby`), which no other device can turn into a mirror; if a room message claims another choice, the host puts its own above it (`mergeStandby`). It ends with the host change, when the player is removed and while the device announces no listener. The chosen device is also first in the takeover order (`rankHosts`).
3. `universalPartyManager` tells the kept room peers who hosts, who the standby is, and on this device to whom or from whom mirrors go (`setRoomRole`, `partyStandby.roleFor`). This also works while no page shows the game.
4. The sealed host sends `{kind: 'mirror', from, to, box}`. Sender, receiver, channel, `rev` and `epoch` are inside the box, so an old, returned or foreign box is refused.
5. A device drops its mirror as soon as it is neither the standby nor the host, when it leaves or is removed, and when the game ends.
6. When the party names a device as host, its peer goes on from the mirror: `hostId` becomes this device (`adoptHost`), the run gets a newer `epoch`, and the guests say `hello` with their keys. The old host's peer, if it is still there, becomes a guest.
7. A handover sends the game before the room (at most 1 s of waiting), because the new host drops its direct connection to the old one as soon as it hears that it hosts. If the mirror is lost all the same, the new host asks again while the game's page is open.
8. Open-state games: a device that hosts again (A → B → A) goes on from the newest state of the run in between, not from its own old one (`RoomStatePeer.hostAgain`, `useRoomReducer`).
9. A guest may connect to the new host only after it took over, so the star repeats the last `views` to a guest that connects later, as it does with `state` (`isReplayedOnStar`).
10. If an old host reloads and publishes an old game with a later start time, the party's host answers with a newer `epoch` (`rivalRun`), in open-state games too.
11. A mirror more than one step behind the shown view is not used. Then, or without a mirror, the takeover notes the game as lost (`lostHost`) as before.

## The free Spieltisch (#1214)

It has its own sync (`useTabletopSync`) and redacts hands and hidden zones per seat, so no guest holds the whole table. `games/tabletop/logic/tableMirrorPeer.ts` (kept in the same peer registry, channel `tabletop-mirror_<room>` on the room transport) carries it:

- **Full once, then deltas.** Bundled tables are 5,700 to 21,100 characters of JSON; imported ones hold their images inline and reach megabytes, and a drag changes the table up to 20 times a second. So the receiver gets the whole table once and then `diffGame` deltas. `assetFiles` is left out (widgets hold what they show; the receiving page keeps its own asset table).
- **Same rules as sealed games:** one receiver (chosen backup or handover target), sealed for its known key, memory only, nothing without WebCrypto. A gap in the sequence asks for the whole table again; until it arrives the older copy stays, because it beats losing the table.
- **Roles.** The new host runs the table once it has it, rewrites its page to `role=tv` (keeping its seat) and sends `running`; the old host then becomes a player (its seat, or its party slot) or watches. Without the table the new host waits and can start again, as with sealed games.
- **Not carried over:** undo history, a running Workshop Lua script's variables, and card animations. Seats send their keys again and get their hands back.
- **Size limit:** the first full table is larger than the `STATE_SNAPSHOT` a joining phone gets (base64 of the sealed box, about a third more), so the largest imports can pass for phones and still be too big for the direct connection's 4,096,000 characters.

Checked over two real room listeners in headless Chromium (`scripts/e2e/room-listener.mjs`, scenarios 8 and 9) and in `tableMirrorPeer.test.ts`.

Limits around the change:

- Moves made while the host changes can be lost: those the old host takes after the new one adopted the copy, those of the new host's own player before the table arrives, and, with a lost host, those made while waiting. The tabletop intents carry no move ids (`EarlyMoves` / `HandledMoves` of the room games are not used here), so nothing is sent again; a lost move is made again by hand. None is applied twice.
- A table whose sealed copy exceeds one message of the direct connection (4,096,000 characters) is not backed up, and is not split into several messages. The receiver drops the copy it had, so a lost host then means a lost table; the host is told. The backup resumes once the table fits again.
- A host takes over another device's table only after the room has named another host and then this one again, and only from a later run; a reloaded old host cannot overwrite it by being newer. Once the returned host has played on, the other table no longer counts, so a move it makes before that table arrives wins over everything played in between. A host that the room no longer names drops its table when the named host sends one.

## Melodiq and Melodiq Notes (#1241)

Decided by the agent on the maintainer's instruction (2026-12-22): both still restart; only Melodiq's queue is carried over.

- **Copy:** every Melodiq phone already receives the queue room state (`melodiq-queue`). It now keeps it with the room engine's snapshot code in a slot of its own (`resumeSlot`, `QUEUE_CARRY_SLOT`: prefix `melodiq_queue_carry_`, no covers, at most 500,000 characters), so no room game overwrites it and it overwrites none; the host dates each state (`at`). No new message and no choice of a standby device: the queue holds nothing the phones do not show.
- **Role change:** the phone page of the device the party names as host offers to open the host page (`PhoneHostOffer`); a host page whose party names another host stops its mic manager and says so (`WebRTCHostProvider` `suspended`, `HostedElsewhereNote`), so one room code has one Melodiq host. Both read `useHostSeat`.
- **Take-over:** when that device hosts Melodiq for the same room code, `QueueCarryOffer` asks (`hooks/useQueueCarry.ts`, `logic/queueCarry.ts`). Songs are matched in the new library by id, USDB number, then artist and title; the song that played comes first and starts from the beginning; the entries go behind the own queue. Songs the library does not have (yet) are named, stay in the copy and are offered again once it has them. A copy older than 12 h is ignored.
- **Not carried:** song files, playback position, scores and history (device-local), and the Melodiq Notes stage (its song is a file on the stage device; the pult room only carries title and parts). The handover dialog says this while one of the two runs.
- **Phone library cache:** a phone keeps its host's song list under its own key (`MELODIQ_PHONE_META_CACHE`); the device's own list moved to a new key, because the old one may hold a host's songs.
- **Limits:** only a device that had Melodiq open as a phone has a copy.

## Limits

- A reload of the host's page is not a host change, so no mirror helps. Word Guess keeps the host's state in that tab's session storage for it, also on a device that got the room by handover or takeover (`keep`, `src/modules/party/logic/sealedGameKeep.ts`, #1249); Imposter and Werewolf do not yet (Q43).
- Without a chosen standby, a sealed game is still lost with its host. The same goes for a takeover by another device.
- A new host has to choose its own standby.
- In a scripted card game, help between players (`SealedGame.helpersOf`) goes on after a host change: the grant is part of the state.
- A new host whose game has not arrived does not deal a new one: its page keeps asking the old host and, after 5 s, offers to start again, with a confirmation (`PartyGameWait`, `useStartsGame`). A reload of that page waits again (`resumeInheritedGame`). Until then the old host goes on running the game.
- If a device loses its key (storage cleared), it announces a new one, which counts as a second key for its id until the host allows it (`PartyDeviceNotice`). If it is the host's own key, each guest is asked, and no backup works until the backup device allowed it.
- The lost host's player keeps their seat, like any player who leaves. The room games no longer wait for them: see "Away players" below. The scripted card games offer the same button.
- A guest's move that went to a lost host, or to a host that no longer runs the game, is sent once more to the next host if that one's views do not name its id (#2169, `sealed/sentMoves.ts`). This holds for a move made on the picture the guest still sees, at most 2 min ago; a repeated tap counts once. If the old host's game went on without the move, or the new host's game stands at a lower revision (a new one), it is dropped and the player decides anew. If the new host's game went on before the guest follows it (others voted), the move is still sent and the game's rules decide. A move the old host still makes and shows after its last copy left (within moments of a handover) is undone on the screen and has to be made again. A move of the standby's own player to the lost host is made when it takes over.
- The new host keeps the moves of its own player until the game arrives (at most 20, a repeated tap counts once) and also sends them, each with an id, to the old host. The game arrives with the ids it already contains, and each new host passes them on, so none of these moves is lost or made twice (`sealed/earlyMoves.ts`; the ids are kept per player and travel inside the boxes). Where the host's views name no ids (a public table without encryption), each move is sent once, without repeats. One legal case counts once by design: two equal Werewolf skips (`SKIP_PLAYER` without a target) tapped before the old host has confirmed the first; the player sees it and taps again.

## Away players (#1215)

The device that runs the game offers "Skip <name>" for a player who is away (`SkipAwayPlayers`: `universalPartyManager.isPresent`, after 6 s of listening). It is a button, not a timeout, because a locked phone must not lose its turn by itself. A skip is a host-only reducer action (`SKIP` / `skip`) for what the game waits on right now; nobody is removed, so the player takes part again when they return. Only players the game waits on are offered, a dialog says what the skip costs, and a help grant never carries it. While offline nobody is offered; after that, after the page becomes visible again or the room was out of hearing, the device listens 6 s before calling anyone away. Limit: Gartic cannot tell the round of a late submit from an app without `roundIndex`, so it may land in the next round.

| Game           | What a skip does                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| Imposter       | card counts as seen; an empty vote that counts for nobody (the player may still vote while the vote is open) |
| Werewolf       | its own "lost phone" skip (`SKIP_PLAYER`, `components/room/RoomSkip.tsx`), not the shared button             |
| Gartic Phone   | a dash, or a drawing without a stroke                                                                        |
| Storyteller    | the turn passes without a sentence                                                                           |
| GuessArt       | the next round, with the next player                                                                         |
| Knister, Qwixx | the roll goes on without their sheet; in Qwixx an away roller passes the dice                                |
| Dice Poker     | the turn passes without a score                                                                              |

Word Guess race needs none: the host already has "End round". In the scripted card games (#1247) a skip makes one decision for an away seat (`SKIP` in `scripted/logic/session.ts`): the most passive legal move (`skipMoves.ts`: pass, draw or take, else the first allowed card), in Skat the cheapest contract (`skatSkip.ts`). A seat whose helper is present is not offered. The hand is shown to nobody, which answers the question of help without consent.

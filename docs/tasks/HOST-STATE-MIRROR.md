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
  at: 2026-12-22
  method: 'Read src/modules/room-game/**, src/modules/party/**, the game hooks named below and src/games/tabletop/hooks/useTabletopSync.ts. Sizes measured with a throw-away Vitest file (JSON length of dealt states). Unit tests in sealed/sealedHostChange.test.ts, roomSnapshot.test.ts, partyHostLoss.manager.test.ts. Imposter through a handover and a lost host over two real room listeners in headless Chromium (scripts/e2e/room-listener.mjs, scenarios 4 and 5); Gartic Phone with the host tab closed (four tabs of one browser over BroadcastChannel). No run on real devices.'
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

The states change with each player action (seconds apart), not continuously. The star carries at most `MAX_CHUNKS` × 16,000 = 4,096,000 characters per message, about 38 such drawings. Gartic Phone sends all books in every state, so a long game with many players can come near that limit; this is a limit of the existing state messages, not of the mirror.

## Decisions

Made by the agent on the maintainer's instruction (issue #1147, 2026-12-22).

| Question                             | Decision                                                                                                                                    | Reason                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Which games must survive?            | Every room game on the shared room engine: Knister, Kniffel, Qwixx, GuessArt, Storyteller, Gartic Phone, Imposter, Werewolf, scripted cards | One engine, so the cost per game is small, and a lost evening's Werewolf is what the issue is about             |
| Which restart in the lobby?          | Free Spieltisch, Melodiq, Melodiq Notes                                                                                                     | Melodiq plays audio files from the host device; the free Spieltisch has its own sync protocol (follow-up issue) |
| May a standby host hold the secrets? | Yes, in memory only and never shown                                                                                                         | It is as trusted as the current host, which holds them today, and it holds them anyway once it hosts            |
| Who gets a mirror?                   | Standby hosts (`hostJoin`), and the room's host if that is not the device running the game. No other guest                                  | Keeps the number of devices with secrets small, and still lets a game follow the room when it was left behind   |
| How is it protected?                 | Sealed with the receiver's key (ECDH, AES-GCM), also over the star. Without WebCrypto no mirror is sent                                     | A mirror must never travel readable, also not over the brokers                                                  |
| How often?                           | After each action, not debounced, before the views of that action                                                                           | The states are small; a debounce would lose up to 2 s of moves                                                  |
| Own channel `mirror_<roomId>`?       | No: message kind `mirror` on the game's channel                                                                                             | Same peer, key exchange and ordering; older clients ignore the kind                                             |
| Opt-in flag per game?                | No                                                                                                                                          | Every sealed game on the engine works the same way                                                              |

## How it works

1. `universalPartyManager` tells the kept room peers who hosts the room and which devices are standby hosts (`setRoomRole` in `roomPeerRegistry.ts`). This also works while no page shows the game.
2. The sealed host sends `{kind: 'mirror', to, rev, epoch, hostKey, box}` to each of those devices whose key it knows from `hello`.
3. When the party names a device as host, its peer goes on from the mirror: `hostId` becomes this device (`adoptHost`), the run gets a newer `epoch`, and the guests say `hello` with their keys.
4. The old host's peer, if it is still there (planned handover, or it comes back), becomes a guest.
5. A guest may connect to the new host only after it took over, so the star repeats the last `views` to a guest that connects later, as it does with `state` (`isReplayedOnStar`).
6. If an old host reloads and publishes an old game with a later start time, the party's host answers with a newer `epoch` (`rivalRun`), in open-state games too.
7. A mirror more than one step behind the shown view is not used. Then, or without a mirror, the takeover notes the game as lost (`lostHost`) as before.

## Limits

- The lost host's player keeps their seat. A game that waits for every player (card seen, votes, a sentence) waits for them until they come back or the new host ends the game. This is the same for any player who leaves.
- An action sent while no device hosts is lost; the player repeats it.
- A takeover by a device that is not a standby host (broker rooms) still loses a sealed game, unless the old host comes back.
- The sealing does not authenticate devices (`sealCrypto.ts`): someone in the room who sends `hello` with a standby host's id would get the mirror, as they could get any seat's view today.

# Tasks

Agent-ready specs for **open** work. Each mirrors a GitHub issue in `suitably/LocalGameGalaxy`. When the issue closes, move the spec to [archive/](../archive/index.md) and update this list. Status checked 2026-11-20 on `main` (issue state via the GitHub API).

| Spec                                                                               | Issue | State on `main`                                                             |
| ---------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------- |
| [Melodiq: one TV path and one host state stream](melodiq-simplify-tv-and-state.md) | —     | done (PRs 1–4c; #1153–#1157)                                                |
| [Classic card games: Cabo, Golf, Mau-Mau, Schwarzer Peter](CARD-CLASSICS.md)       | —     | done (PR #784)                                                              |
| [Card games onto the Spieltisch](CARD-GAMES-TO-SPIELTISCH.md)                      | —     | done (PRs #788–#792)                                                        |
| [One game catalogue: hub, Spieltisch, party picker](GAME-CATALOG-RESTRUCTURE.md)   | —     | phases 0–4.2 done (4.3 optional); 5.1 next                                  |
| [Stammtisch: saved party room with remote help](STAMMTISCH.md)                     | —     | all six slices done                                                         |
| [Linux host app (Ludus): remaining slices](LINUX-HOST-APP.md)                      | —     | slice 1 done; Flatpak next                                                  |
| [Desktop host app for Windows, macOS, Linux](DESKTOP-HOST-APP.md)                  | —     | built; run on Linux x64 only; Windows, macOS and signing open               |
| [Host control page (ADR-0019): slices](HOST-CONTROL-PAGE.md)                       | —     | proposed; nothing built; waits for Q54                                      |
| [Android app as Melodiq song host](ANDROID-SONG-HOST.md)                           | —     | slices 1–3 built; no run on a device yet                                    |
| [Party rooms without a server (ADR-0014): remaining slices](SERVERLESS-ROOMS.md)   | —     | codec, link, late-joiner state merged; transport switch next                |
| [Room listener (ADR-0014 path A): design and slices](ROOM-LISTENER.md)             | —     | party and room games work in Chromium; Android built; Flatpak, devices open |
| [Melodiq phones on the room's star](MELODIQ-ON-THE-STAR.md)                        | —     | done (#1143); TV screen and real devices open                               |
| [Two host-capable devices (ADR-0015): slices](TWO-HOSTS.md)                        | —     | handover and host loss built; played-tonight sync and device runs open      |
| [Running games survive a host change](HOST-STATE-MIRROR.md)                        | #1147 | built; no run on real devices                                               |
| [Game-rule decisions of the logic audit](ISSUE-1175-game-rule-decisions.md)        | #1175 | done                                                                        |
| [UX/UI audit December 2026](UX-AUDIT-2026-12.md)                                   | —     | F1–F10 fixed (F7 partly accepted)                                           |
| [Architecture audit December 2026](ARCHITECTURE-AUDIT-2026-12.md)                  | —     | slices done (AR-6 partly); AS-1, AS-2, AS-14 await decisions                |

Archived 2026-11-20 (issue closed or work verified in code): #356, #359, #360, #539, #647, the settings unification and SOLID-14, all in [archive](../archive/index.md).

Archived 2026-12-21: SOLID-13 (#1152).

# Tasks

Agent-ready specs for **open** work. Each mirrors a GitHub issue in `suitably/LocalGameGalaxy`. When the issue closes, move the spec to [archive/](../archive/index.md) and update this list. Status checked 2026-11-20 on `main` (issue state via the GitHub API).

| Spec                                                                                      | Issue       | State on `main`                                                                      |
| ----------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------ |
| [Eliminate `any` in Melodiq](ISSUE-SOLID-13-eliminate-typescript-any-types-in-melodiq.md) | —           | open (see [warning budget](../tech/coding-conventions.md#eslint-warning-budget))     |
| [Melodiq: one TV path and one host state stream](melodiq-simplify-tv-and-state.md)        | —           | plan (maintainer decision 2026-12-15); PR 1 next                                     |
| [Classic card games: Cabo, Golf, Mau-Mau, Schwarzer Peter](CARD-CLASSICS.md)              | —           | done (PR #784)                                                                       |
| [Card games onto the Spieltisch](CARD-GAMES-TO-SPIELTISCH.md)                             | —           | done (PRs #788–#792)                                                                 |
| [One game catalogue: hub, Spieltisch, party picker](GAME-CATALOG-RESTRUCTURE.md)          | —           | phases 0–4.2 done (4.3 optional); 5.1 next                                           |
| [Stammtisch: saved party room with remote help](STAMMTISCH.md)                            | —           | draft, slice 1 next                                                                  |
| [Linux host app (Ludus): remaining slices](LINUX-HOST-APP.md)                             | —           | slice 1 done; Flatpak next                                                           |
| [Party rooms without a server (ADR-0014): remaining slices](SERVERLESS-ROOMS.md)          | —           | codec, link, late-joiner state merged; transport switch next                         |
| [Room listener (ADR-0014 path A): design and slices](ROOM-LISTENER.md)                    | —           | party lobby and room games work in Chromium; Flatpak, Android, Melodiq, devices open |
| [Two host-capable devices (ADR-0015): slices](TWO-HOSTS.md)                               | —           | planned; blocked by path A                                                           |
| [UX/UI audit December 2026](UX-AUDIT-2026-12.md)                                          | —           | S1–S4 done; follow-ups F6–F10 open                                                   |
| [Hub and play modes: game first, party room on demand](HUB-PLAY-MODES.md)                 | #1176–#1180 | planned (maintainer decision 2026-12-21); slices 1, 2, 5 can start                   |

Archived 2026-11-20 (issue closed or work verified in code): #356, #359, #360, #539, #647, the settings unification and SOLID-14, all in [archive](../archive/index.md).

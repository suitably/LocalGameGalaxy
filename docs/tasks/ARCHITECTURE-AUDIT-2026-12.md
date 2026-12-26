---
type: Task
title: 'Architecture audit December 2026'
description: 'Findings of the architecture sweep (client, companion server, gates and test setup) with evidence counts, behaviour-neutral refactor slices and decisions for the maintainer.'
tags: [audit, architecture, refactor]
status: draft
generated:
  at: 2026-12-21T00:10:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-21T00:00:00Z
  method: 'node scripts/check-architecture.mjs (full, all pass), eslint warning counts by rule, baseline files in scripts/, wc on the largest files, two read-only review agents with grep evidence; claims of the reviews not re-read line by line.'
sources:
  - 'docs/workflows/audit-loop.md'
  - 'scripts/check-architecture.mjs'
---

# Architecture audit December 2026

Flow: [audit-loop.md](../workflows/audit-loop.md). The boundary gates pass on the whole repository (no cycles, no cross-game imports, layer order, module entry points, storage wrapper), so this audit is about what they cannot see and about the debt held in ratchets.

## Evidence

| Measure                                  | Value                                                             |
| ---------------------------------------- | ----------------------------------------------------------------- |
| Dead code (knip baseline)                | 416 issues: 278 exports, 117 types; Game Table 124, server 46     |
| Lint warnings                            | 69 in 47 files: 23 `any`, 14 `max-lines`, 12 `exhaustive-deps`    |
| Logic files with 0 % coverage            | 21                                                                |
| Deprecated `storage.*` settings wrappers | 19 wrappers, 112 calls in 31 files                                |
| Hand-written host checks in room games   | 9 places, 10 `*RoomAllows` functions; default `authorize` is open |
| Server `c.req.json().catch(() => ({}))`  | 27 calls, no shared body helper, no `app.onError`                 |

## Findings and slices

All slices are behaviour-neutral unless marked. Status: open / fixed / decision.

| Id    | Sev | Finding                                                                                              | Slice | Status   |
| ----- | --- | ---------------------------------------------------------------------------------------------------- | ----- | -------- |
| AR-1  | H   | Side effects inside `setState` updaters (6 sites; Word Guess can count a game twice)                 | C3    | done     |
| AR-2  | H   | Deprecated `storage.*` wrappers still used 112 times                                                 | C1    | done     |
| AR-3  | H   | Host check and `*RoomAllows` hand-written per game; `authorize` defaults to "allow everything"       | C6    | done     |
| AR-4  | M   | Two party share-link builders (party module and Gartic Phone)                                        | C2    | done     |
| AR-5  | M   | Persisted state parsed per game, 13 unchecked casts                                                  | C8    | done     |
| AR-6  | M   | Game rules in hooks: Darts, Word Guess, Draw & Guess, Melodiq scoring                                | C4/C7 | partly   |
| AR-7  | M   | Game Table reducer calls `Math.random()` / `Date.now()` although a context with rng and clock exists | C2    | done     |
| AR-8  | M   | `qwixxReducer.ts` 717 lines: scoring, rules and reducer in one file                                  | C7    | done     |
| AR-9  | M   | Werewolf `gameReducer.ts` 599 lines, one 290-line case                                               | C5    | done     |
| AR-10 | L   | `storageCore.ts`: key registry and engine in one file                                                | C1    | done     |
| AR-11 | M   | Stale-closure risks behind `exhaustive-deps` disables (Melodiq sync effects) — may change behaviour  | C3    | done     |
| AR-12 | L   | 9 `any`, 5 `@ts-ignore` (File System Access API needs one type file)                                 | C3    | done     |
| AS-3  | M   | Media serving duplicated in two server plugins; 500 responses leak error text                        | S1    | done     |
| AS-4  | M   | JSON body parsing repeated 27 times, malformed JSON treated as empty                                 | S1    | done     |
| AS-5  | M   | No central server error handler; fire-and-forget calls can crash the process                         | S1    | done     |
| AS-6  | M   | File-system work inline in routes, song delete and lyrics edit without the folder lock               | S1    | done     |
| AS-7  | M   | Server tests run a possibly stale `dist`                                                             | S1    | done     |
| AS-10 | M   | About 46 unused server exports                                                                       | S1    | done     |
| AS-15 | L   | Signaling `/` handler lacks a `return`                                                               | S1    | done     |
| AS-11 | M   | Five empty baseline files could be hard rules                                                        | G1    | done     |
| AS-12 | L   | `ci:gates` (GitLab) weaker than GitHub CI; `check:changelog` cheap enough for pre-push               | G1    | done     |
| AS-1  | H   | Melodiq server auth is a path allow-list; any valid key may delete songs, upload, install software   | —     | decision |
| AS-2  | H   | Relay routes have no auth                                                                            | —     | decision |
| AS-14 | M   | No DOM/hook test library, so hooks cannot be tested (new dev dependencies)                           | —     | decision |

Later rounds: dead-code removal on the client (after the splits above, to avoid edit conflicts), coverage for the 21 untested logic files, AR-13 flag-heavy state types.

## Slices

- **C1** `src/lib/storage.ts`, `src/lib/storageCore.ts` (+ new `storageKeys.ts`) and every caller of the deprecated wrappers.
- **C2** `src/games/garticphone/logic/shareUrl.ts` + its callers; `src/games/tabletop/logic/tabletopReducer.ts` (rng/clock from the context only).
- **C3** Melodiq and shared hooks: updater side effects (not Word Guess), `any`/`@ts-ignore` sites, the four sync effects.
- **C4** `src/games/darts`: rules into `logic/dartsReducer.ts`.
- **C5** `src/games/werewolf/logic`: split the reducer.
- **C6** `src/modules/room-game/authorize.ts` + the room files of the games (after the logic audit's last round).
- **C7** `src/games/wordle` (submit logic out of the updater), `src/games/qwixx` (file split) (after the logic audit's last round).
- **C8** `getValidated` in `src/lib/storage`, one game at a time.
- **S1** `server/src`, `signaling/src/index.js` (one agent; builds are not parallel-safe).
- **G1** `scripts/`, `package.json` scripts, `.husky/`, `AGENTS.md` wording for the hard rules.

## Decisions for the maintainer

1. **Server auth model (AS-1):** protect all Melodiq and Game Table routes by default and require management rights (or the master token) for delete, upload, download, install and refresh? Today a guest key can do all of that.
2. **Relay (AS-2):** keep the relay routes open (LAN play) and document it, or require a token?
3. **Hook tests (AS-14):** add `jsdom` and `@testing-library/react` as dev dependencies so hooks can be tested?

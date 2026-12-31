---
type: Howto
title: 'Audit loop: find, delegate, verify, repeat'
description: 'Default way of working for any improvement sweep (UX/UI, architecture, logic bugs, performance, accessibility, i18n, security): a strong orchestrator collects evidence with scripts, writes findings into one spec, delegates every fix to cheaper subagents in parallel, verifies with the same scripts and repeats until a sweep is clean.'
tags: [agents, claude-code, workflow, audit, subagents]
status: draft
generated:
  at: 2026-12-20T23:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-20T00:00:00Z
  method: 'Written from the UX audit of December 2026 (10 rounds, 13 PRs); checked .claude/agents/*.md, .claude/skills/audit/SKILL.md, AGENTS.md §3 and §8, npm script names in package.json.'
sources:
  - '.claude/skills/audit/SKILL.md'
  - '.claude/agents/slice-implementer.md'
  - 'docs/tasks/UX-AUDIT-2026-12.md'
  - 'AGENTS.md'
---

# Audit loop: find, delegate, verify, repeat

Use this whenever the request is "evaluate / improve / unify / find problems in X" and the result will be several small, independent fixes. It is the maintainer's preferred way of working (2026-12-20) and overrides the inline default of [multi-agent-token-strategy.md §3](multi-agent-token-strategy.md#3-decision-rule-delegate-or-not) for this kind of work. A single ticket still goes through `/issue`.

Entry point: **`/audit <topic> [scope]`** ([`.claude/skills/audit/SKILL.md`](../../.claude/skills/audit/SKILL.md)). First use: [UX audit December 2026](../tasks/UX-AUDIT-2026-12.md).

## 1. Roles

| Role         | Model                                        | Does                                                                      |
| ------------ | -------------------------------------------- | ------------------------------------------------------------------------- |
| Orchestrator | strongest (main session)                     | evidence, findings, spec, slicing, review, commit, PR, merge when allowed |
| Implementer  | `slice-implementer` (Sonnet); Haiku for tiny | one slice inside a file fence; narrowest checks only; ≤ 10-line report    |
| Hard case    | strongest model as subagent                  | one root-cause hunt the orchestrator has narrowed down (e.g. a sync race) |
| Gates        | `gate-runner` (Haiku) or the orchestrator    | AGENTS.md §8 once per round, before the commit                            |

The orchestrator does not implement fixes itself, except one-line changes that are cheaper than a prompt.

## 2. The loop

1. **Evidence by script, not by reading code.** Build one repeatable script per audit and keep it; it is also the regression test of every later round (§3). Tests that stay in the repository go into the behaviour-named test file of the unit ([naming rule](../tech/coding-conventions.md#test-files)), not into a file per audit round.
2. **Findings into one spec** `docs/tasks/<TOPIC>-AUDIT-<YYYY-MM>.md`: a table (id, finding, where, status) and one short paragraph per slice. Confirm each cause with one grep before delegating. Report everything you see, also outside the current focus — a finding that was noticed but not written down is the most expensive kind.
3. **Slice** by disjoint files. Each slice names the files it may edit and the ones it must not.
4. **Delegate every slice in one message** so the agents run in parallel. A prompt is: spec path, slice id, start grep, file fence, report cap (≤ 8 lines). No chat history.
5. **Verify, do not trust reports.** `git diff --stat`, re-run the evidence script, look at the result yourself. Send a slice back with the concrete miss instead of fixing it inline.
6. **Gates, commit, PR.** One PR per slice or coherent group; `changelog.d/` and `docs/log.d/` fragments. Before pushing also run the CI-only ratchets that hooks skip (`npm run check:deadcode`, `npm run check:docs`).
7. **Merge** only with the maintainer's permission for this audit; without it, leave PRs open and continue on top of them.
8. **Next round without waiting** for a message: re-run the evidence script, add a new round to the spec, repeat. Stop when a full sweep finds nothing new.

## 3. Evidence by topic

| Topic               | Evidence script or command                                                                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX / UI             | Playwright sweep of every route at laptop, phone, landscape, dark mode, 130 % text: screenshots as contact sheets plus DOM metrics (overflow, control size, font size, unnamed buttons, raw translation keys)       |
| Accessibility       | axe run per route, keyboard-only walk, contrast of theme pairs                                                                                                                                                      |
| Architecture        | `node scripts/check-architecture.mjs` (full report), `npm run check:deadcode`, `npm run check:duplicates`, `npm run check:budget`, the baseline files in `scripts/*-baselines.json` (every entry is a known debt)   |
| Logic bugs          | drive the real flow end to end with several browser contexts (one per device) and count failures over N runs; for pure logic, property-style tests against `logic/*.ts`; `npm run test:coverage` for untested rules |
| Sync / multi-device | local MQTT-over-WebSocket broker plus `context.routeWebSocket` so runs are deterministic; then one run on a real phone against production                                                                           |
| Performance         | `npm run build` chunk sizes, Lighthouse with the pre-installed Chromium, React profiler on the slow route                                                                                                           |
| i18n / copy         | key cross-check de ↔ en, raw-key detector in the rendered DOM, grep for fallback strings in `t(`                                                                                                                    |

A flaky bug counts as a finding only with a number ("0/10 guests got a card"); the same number after the fix is the proof.

## 4. Decisions and limits

- **Maintainer decisions** (product, layout, architecture direction) go to [`docs/open-questions.md`](../open-questions.md) marked _(user)_. Do not block on them: continue with everything else and list them in the status.
- **Architecture changes** beyond a fix get an ADR with status Proposed; no code until it is accepted.
- **A separate topic** that grows out of the audit (e.g. a transport redesign) moves to its own session with a written brief, so the audit context stays small.
- **Real devices**: ask before using a device session; no screenshots of the real screen, no private data, mask room ids and keys in reports.
- **Every status says what was not verified** (real device, screen reader, production path) — "all checks green" is not "perfect".

## 5. Token rules

- Texts short everywhere: prompts ≤ 8 lines, reports ≤ 10 lines, status to the user as bullets.
- Shared instructions for all agents of a round live in one brief file that each prompt names, not in every prompt.
- Commit after each verified slice. A container restart loses agent reports and servers, not committed work.
- Do not poll CI; subscribe to the PR and continue with the next round meanwhile.

---
name: audit
description: Run an improvement sweep of suitably/LocalGameGalaxy as an audit loop — the strong session model collects evidence with scripts, writes findings into one spec and delegates every fix to cheaper subagents in parallel, then verifies and repeats until a sweep is clean. Use for requests like "evaluate / improve / unify / find problems in X" (UX/UI, architecture, logic bugs, sync, performance, accessibility, i18n), e.g. "/audit architecture src/modules".
argument-hint: <topic> [scope or notes]
---

# /audit $ARGUMENTS

Follow [docs/workflows/audit-loop.md](../../../docs/workflows/audit-loop.md). Run this in the **strongest** model; it orchestrates and does not implement.

The first word of the arguments is the topic; the rest is the scope or the user's notes.

## 0. Resume or start

- `ls docs/tasks/*AUDIT*.md`, `git status`, open PRs. A spec for this topic exists → continue at its first open finding or start the next round.
- Otherwise create `docs/tasks/<TOPIC>-AUDIT-<YYYY-MM>.md`.
- `grep -n -i "<topic>" docs/open-questions.md` — never silently fix an item marked _(user)_.

## 1. Evidence

Build the evidence script for the topic (workflow §3) in the scratchpad and run it. Look at aggregated output (contact sheets, counts, failure rates), not at source files.

## 2. Findings and slices

Write the findings table and the slices (disjoint files, file fence per slice) into the spec. One grep per finding to confirm the cause. Include what you noticed outside the focus.

## 3. Delegate

Start all slices of the round in one message: `slice-implementer` (Sonnet) by default, Haiku for one-file changes, the strongest model only for a narrowed-down root-cause hunt. Prompt: spec path, slice id, start grep, file fence, "report ≤ 10 lines".

## 4. Verify and ship

- `git diff --stat`, re-run the evidence script, send misses back to the agent.
- Gates (AGENTS.md §8) plus `npm run check:deadcode` and `npm run check:docs`; `changelog.d/` and `docs/log.d/` fragments; commit; PR; subscribe to it.
- Merge only if the maintainer allowed merging for this audit.

## 5. Repeat

Start the next round without waiting for the user. Stop when a full sweep finds nothing new. Final status: findings fixed, decisions waiting in `docs/open-questions.md`, and what was **not** verified.

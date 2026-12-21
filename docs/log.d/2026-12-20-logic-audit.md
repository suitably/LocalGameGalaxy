## 2026-12-20 — Logic audit round 1 (agent)

- New `docs/tasks/LOGIC-AUDIT-2026-12.md`: 52 findings with a failing `*.audit.test.ts` each, fix slices, and 14 rule questions for the maintainer.
- `docs/tech/sync-protocol.md`: room-game state messages carry an optional host `epoch`; a restarted host is followed instead of ignored.
- `docs/open-questions.md`: Q36 points to the audit's question list.
- Round 2 added to the spec: 32 findings (companion server, room variants, shared library code), all fixed; questions list now 17 items.
- `docs/tech/server-security.md`: `/api/config/*` writes need management rights; upload and symlink rules.
- Round 3 added: 13 findings in the last unread areas and 5 regressions of earlier fixes found by a review (room epoch rule redesigned: later epoch always wins).

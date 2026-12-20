## 2026-12-20 — Audit loop as the default flow for improvement sweeps (agent)

- New `docs/workflows/audit-loop.md`: generalises the UX audit flow to any sweep (architecture, logic bugs, sync, performance, accessibility, i18n) with evidence scripts per topic, decision handling and token rules.
- New skill `.claude/skills/audit/SKILL.md` (`/audit <topic>`); `CLAUDE.md` session start points to it.
- `docs/workflows/multi-agent-token-strategy.md` §8 now links to the new doc instead of holding the steps; `docs/index.md` and `docs/workflows/index.md` list it.

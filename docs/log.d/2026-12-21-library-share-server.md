## 2026-12-21 — library share routes of the companion server, TWO-HOSTS slice 7 (agent)

- `tech/server-security.md` §3b: the read-only library share for one other device on the LAN (owner routes, separate in-memory share token instead of an API key, one-time code, 2-hour limit, LAN check, manifest / item / ranged file routes, what is and is not shared). This decides ADR-0015 open point 3: API keys have no read-only scope.
- `tech/architecture.md`: server section names `server/src/plugins/share/`.
- `open-questions.md`: Q40 added (share length; third-party tabletop games left out).
- ADR-0015 itself is on another branch (PR #1125) and is corrected after that PR is merged.

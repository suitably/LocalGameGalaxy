## 2026-12-21 — library share routes of the companion server, TWO-HOSTS slice 7 (agent)

- `tech/server-security.md` §3b: the read-only library share for one other device on the LAN (owner routes, separate in-memory share token instead of an API key, one-time code, 2-hour limit, LAN check, manifest / item / ranged file routes, what is and is not shared). This decides ADR-0015 open point 3: API keys have no read-only scope.
- `tech/architecture.md`: server section names `server/src/plugins/share/`.
- `open-questions.md`: Q40 added (share length; third-party tabletop games left out).
- `adr/0015-two-host-devices.md`: open point 3 decided, "Manifest first" corrected (sizes in the list, hashes per item). `tasks/TWO-HOSTS.md`: slice 7 marked built.

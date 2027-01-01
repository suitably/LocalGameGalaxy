## 2027-01-01 — library sharing follows the loaded plugins, #2600 (Claude Code)

- [server-security](../tech/server-security.md) §3b, §3c and [architecture](../tech/architecture.md) §3.6: `melodiq` and `tabletop` register what they share (`plugins/share/kinds.ts`); separation routes only with `melodiq`. Code outside `docs/` changed.
- Decision: without `melodiq`, `GET /api/share/process` on the TLS port stays and answers `no_library`. With a `404` the asking device would tell its user that this one needs an update.
- Decision: the copy list leaves out what this server has no plugin for instead of showing it and failing, so "select all" copies only what can arrive.

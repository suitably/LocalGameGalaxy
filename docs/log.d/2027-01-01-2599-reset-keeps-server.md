## 2027-01-01 — Melodiq's reset leaves the companion server alone, #2599 (Claude Code)

- [melodiq-architecture](../tech/melodiq-architecture.md): the server's address and switch are no Melodiq settings any more; only `src/lib/companion/companionSettings.ts` reads and writes them. Code outside `docs/` changed.
- Decision: no migration for devices on which an earlier reset stored "off". The stored values look the same as a switch somebody turned off, and connecting a server turns it on again.

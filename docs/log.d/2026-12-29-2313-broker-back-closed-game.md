## 2026-12-29 — a broker that is back is caught up without the game's screen (Claude Code)

- `tech/sync-protocol.md`: `LastStatePublisher` hears a closed game over days itself (`standIn`, `importReceived`) until it has published, instead of waiting for the next opening or sending an unconfirmed state as it was (#2313).

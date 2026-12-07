## 2026-12-07 — Spieltisch: the host locks player functions (agent)

- `tech/tabletop-engine.md`: new § Player functions (#926) — `lockedForPlayers` per widget, `lockedHandRequests` per game, `LOCK_HAND_REQUESTS`, host dialog `PlayerFunctionsDialog`, phone controls leave locked things out; § Intent authorization rejects actions on locked widgets (`usesPlayerLock`); § Hand requests notes the lockable tabs. Code changed in `src/games/tabletop`.

## 2026-12-07 — Spieltisch: player areas (agent)

- `tech/tabletop-engine.md`: new § Player areas (#928) — a player area is a seat-owned hidden zone (`HiddenZone.playerArea`); the host's "Player areas" dialog picks off / one / two areas per player (`SET_PLAYER_AREAS`, `applyPlayerAreas`, strip below the table, `playerAreas.top`), lists every seat's zones as shown or hidden, and "Put into area of …" in the widget context menu; § Seats notes that "My area" is always offered and the phone surface now uses the phone's seat (`viewerSeat`); § Intent authorization lists `LOCK_HAND_REQUESTS` and `SET_PLAYER_AREAS` as host-only.
- `tech/data-models.md`: `playerAreas` on the game, `playerArea` on a hidden zone.

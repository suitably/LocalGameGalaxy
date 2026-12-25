en: **Tabletop saves on the server:** they survive a crash while saving, and the list opens faster.
de: **Spieltisch-Spielstände auf dem Server** überstehen Abstürze beim Speichern; die Liste öffnet schneller.

- **Companion server: a crash no longer damages table states** (#1745, #1494): saves, templates, saved games and bar marks are written to a temp file and renamed, so the old file stays until the new one is complete; an unreadable save is logged.
- **Companion server: the list of table states no longer reads every game state** (#1536): names and owners lie in small files of their own (`.states/saves-meta/`), written for older saves on first use.

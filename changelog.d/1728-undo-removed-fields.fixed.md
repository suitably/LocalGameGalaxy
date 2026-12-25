en: **Table:** undoing the first hidden zone, player areas or a lock now reaches the phones too.
de: **Spieltisch:** Rückgängig bei Sichtschutz, Spielerbereichen und Sperren kommt auch auf den Handys an.

- **Tabletop: undo of a new game field syncs** (#1728): a delta marks a removed top-level field with `null`, because JSON drops `undefined`; `applyGameDelta` deletes it.

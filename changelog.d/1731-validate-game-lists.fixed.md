en: **Table:** hand-written game files with missing lists or broken buttons no longer crash the table.
de: **Spieltisch:** Selbst geschriebene Spieldateien mit fehlenden Listen oder defekten Knöpfen stürzen nicht mehr ab.

- **Tabletop: loaded games are checked for lists and routines** (#1731): `validateAndSanitizeGame` fills `childIds` / `cardIds`, keeps only ids in them and empties button routines and triggers that do not parse, for every source.

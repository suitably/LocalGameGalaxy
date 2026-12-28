en: **Game Table:** two devices saving a game with the same name at the same moment both keep their game.
de: **Spieltisch:** Speichern zwei Geräte gleichzeitig ein Spiel mit demselben Namen, bleiben beide erhalten.

- **Companion server: games saved with the same name at the same moment no longer overwrite each other** (#2275): `POST /api/tabletop/games` looked for a free folder name and created the folder later, so two simultaneous requests got the same folder and id, both were told that it worked, and one game was lost. The request now claims its folder by creating it and takes the next number when somebody else was faster.

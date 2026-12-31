en: **Game Table:** "Rescan" shows a new game on your server at the first tap.
de: **Spieltisch:** „Neu scannen“ zeigt ein neues Spiel auf deinem Server schon beim ersten Tippen.

- **Game Table: "Rescan" waits for the server's scan** (#2272): the list was loaded before the server had read its folders, so a new game appeared only after the second tap; the button in the settings showed the old number of games, or an error when a scan was already running. `POST /api/tabletop/games/refresh` now answers when the scan is done, and the app also waits for the end of the scan of an older server.

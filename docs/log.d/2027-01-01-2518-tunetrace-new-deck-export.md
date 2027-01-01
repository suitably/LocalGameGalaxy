## 2027-01-01 — TuneTrace: new decks and CSV export, #2518 (Claude Code)

- [architecture](../tech/architecture.md): `logic/newDeck.ts`, `logic/deckExport.ts` and their dialogs; new shared `src/lib/saveTextFile.ts`, which replaces two copies of the same download function.
- [persistence](../tech/persistence.md), [data-models](../tech/data-models.md), [game-catalog](../tech/game-catalog.md): `TuneTraceDB` version 6 adds the tables `files` (text of the CSV file a deck was read from) and `created` (decks the user started). The text has a table of its own because the deck list is read on every change and only an export needs it.
- Decision: the name of an exported deck goes into a second file, `playlists.csv`, as in the collection, because the deck file has to stay in the collection's format. Each file has its own button: browsers ask or refuse when one tap starts two downloads.
- A corrected video empties the cells `Hashed Info` and `Youtube-Title` in the export, as in a submission without an answer from YouTube. The artist type of TuneTrace's JSON files has no column in the collection and is not exported.
- [deployment](../tech/deployment.md): `TextFilePlugin.java` saves files in the Android app. **Unverified:** not run on a device.

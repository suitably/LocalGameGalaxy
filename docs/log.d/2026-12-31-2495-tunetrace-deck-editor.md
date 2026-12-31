## 2026-12-31 — TuneTrace: deck editor and quick entry, #2495 (Claude Code)

- [persistence](../tech/persistence.md), [data-models](../tech/data-models.md), [game-catalog](../tech/game-catalog.md), [architecture](../tech/architecture.md): `TuneTraceDB` version 5 with the tables `removed` and `unplayable`; decks keep the cards their list names without a usable video (`Deck.incomplete`), apart from the playable ones.
- Decisions: a card taken out stays in the editor's list with an undo, and its removal ends by itself once the list has another song for the number; an added card is deleted after a question, because nothing brings it back. "Does not play" is only what a player on this device was refused (errors 2, 100, 101, 150), until the video plays again. Code outside `docs/` changed.
- Not part of it: new decks and CSV export, and one pull request for all changes of a deck; both are issues of their own, split from #2495.

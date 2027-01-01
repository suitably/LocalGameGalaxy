## 2027-01-01 — TuneTrace: submit a deck restored from an export, #2557 (Claude Code)

- [architecture](../tech/architecture.md): `logic/restore.ts`, `logic/fileChanges.ts`, `components/DeckComparison.tsx`.
- [persistence](../tech/persistence.md), [data-models](../tech/data-models.md): the table `files` of `TuneTraceDB` has the optional field `isList`. No new version: the field is not indexed, and a file without it is only offered for comparison.
- [privacy-notice](../tech/privacy-notice.md) and both privacy pages: comparing asks `api.github.com` for the commits of one file and loads each version.
- Decision: the base of a restored deck is found in the history of the collection's file, not written into the export. So the deck file stays in the collection's format, and exports saved before this change work too.
- Limits: a value the collection had earlier counts as an old list unless the deck has something else from the commit that replaced it, so a correction back to such a value may not be offered. A deck in which most cards differ from the collection's, or which lacks most of its cards, counts as entered independently; then only its additional cards are offered. Renames of a file are not followed.

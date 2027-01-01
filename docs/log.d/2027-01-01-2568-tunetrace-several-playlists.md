## 2027-01-01 — TuneTrace: timeline game over several playlists, #2568 (Claude Code)

- [architecture](../tech/architecture.md), [game-catalog](../tech/game-catalog.md): `logic/deckMix.ts` makes one deck of the ticked playlists, so `logic/timeline.ts` and the round did not change; `hooks/useDeckMix.ts`, `components/DeckMixChoice.tsx` and `DeckMixDialog.tsx` choose them.
- Decision: in a mix, songs are told apart by title and first artist too (`songKey` in `logic/alternatives.ts`), not only by `youtubeId`: two lists often have different videos of the same song, and the players would hear it twice. The price: two parts of a song whose titles differ only in brackets count as one. A single playlist is played as before.
- Decision: of several versions of a song the one with a year wins, then the one corrected on this device, then the first.
- Decision: the ticks are in a dialog, because a device can have dozens of playlists and the setup has four more settings. They last as long as the timeline game is open, like the target.
- [persistence](../tech/persistence.md): the best result together is kept per selection, under the sorted deck ids joined with `+` in `TUNETRACE_TOGETHER_BEST`; results of single playlists keep their key. Code outside `docs/` changed.

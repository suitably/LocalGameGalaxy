## 2026-12-24 — Card score sheets and the Imposter and Whisperword rounds survive a reload (agent)

- `tech/persistence.md`: new section "Running rounds" for `CARDS_CURRENT_GAME`, `IMPOSTER_ROUND` and `WHISPERWORD_ROUND`; key count corrected. `tech/game-catalog.md`, `tech/architecture.md` (`SavedRoundCard`, options of `usePausableCountdown`) and `tech/sync-protocol.md` (question before "End game for everyone") follow. Code outside `docs/` changed (#1374).
- Decision: the header button of a card tracker leaves the page like in the other games; the way to the setup is the new menu item "New game", which asks.
- Decision: the clock of a saved round stands still while the page is closed, and a finished round is not offered again.

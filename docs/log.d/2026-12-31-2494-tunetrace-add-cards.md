## 2026-12-31 — TuneTrace: added cards and new editions, #2494 (Claude Code)

- [persistence](../tech/persistence.md), [data-models](../tech/data-models.md), [game-catalog](../tech/game-catalog.md), [architecture](../tech/architecture.md): `TuneTraceDB` version 4 with the table `added`; cards entered after a scan, merged into the decks when they are read, and submitted by pull request or issue. `openForkPullRequest` can create a file (`isNew`).
- The collection's column `Hashed Info` is the SHA-256 of the video's title and channel name as YouTube's oEmbed answers them (its `verifyYoutubeLinks.py` at commit 26e338f); new rows carry it, because the script's `--check` counts a row without it as changed.
- [secrets-management](../tech/secrets-management.md), [i18n-strategy](../tech/i18n-strategy.md), both public privacy notices: the GitHub key and the report also cover added cards. Code outside `docs/` changed.
- Review of the pull request (#2511): a deck that only holds added cards asks the collection again before another card of it is entered by hand; the running song is silent while a card is added; an added card keeps needing a year when it is changed.

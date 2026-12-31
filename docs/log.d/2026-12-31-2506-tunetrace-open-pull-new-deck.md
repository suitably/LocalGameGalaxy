## 2026-12-31 — TuneTrace: decks newer than the open pull request, #2506 (Claude Code)

- [architecture](../tech/architecture.md), [i18n-strategy](../tech/i18n-strategy.md): `openForkPullRequest` merges the repository's newest commit into the branch of the open pull request (`POST /repos/{fork}/merges` with the commit, after `merge-upstream` when the fork does not know it) when a file to change is missing there; otherwise the branch stays as it is. A refused merge is an `OutdatedPullRequestError` with its own sentence.
- **Unverified:** GitHub's answers to that merge (201 with the commit, 204 without a body, 404 for an unknown commit, 409 for a conflict) are from its documented API and only tested against a fake, not on the real GitHub.
- An open pull request with a new edition and a new deck of the collection both add a line at the end of `playlists.csv`; GitHub may see a conflict there, which ends in that sentence.

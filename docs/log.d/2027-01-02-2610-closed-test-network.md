## 2027-01-02 — Web tests open no connections and run in random order, #2610 (Claude Code)

- [testing-guide](../tech/testing-guide.md) §3: the setup file that refuses connections, the texts without HTTP, the random order in CI and how to repeat it; the sentence that there is no DOM environment was outdated. Code outside `docs/` changed.
- Decision: a refused connection fails the test, not only the request, because most callers swallow the error and it would stay unseen.
- Decision: in tests `t()` answers with the keys, as it did when the request for the texts failed, and not with the real texts.
- Eight test files depended on their order (`SavedStoriesCard`, `joinLinkFailed`, `useSessionEnd`, `SongLibraryProvider.phone`, `wordleStorage`, `partyCertificate`, `useViewerFit`, `useStoredSettings`): a value one test left was the next one's start.

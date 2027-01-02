## 2027-01-02 — Song texts in Windows-1252, #2604 (Claude Code)

- [song-pipeline](../tech/song-pipeline.md): how a `.txt` is decoded and written, and the former id `garbledId`. [server-security](../tech/server-security.md) §3b: stems and lyrics from another device now also for texts that are not UTF-8. [persistence](../tech/persistence.md), [architecture](../tech/architecture.md) and the [test script](../operations/host-features-test-script.md) to match. Code outside `docs/` changed.
- Decision: own tables instead of `TextDecoder`, which knows Windows-1252 and 1250 only where Node comes with full ICU data.
- Decision: a file is converted only when something else changes it, as it belongs to the user.
- Decision: the songs get the id of their real title and artist. Keeping the old one would have needed a mark in every song folder, because a converted file no longer shows what it was.

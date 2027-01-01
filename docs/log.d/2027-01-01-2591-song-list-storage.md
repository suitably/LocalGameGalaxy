## 2027-01-01 — Melodiq: large song libraries, #2591 (Claude Code)

- [persistence](../tech/persistence.md), [song-pipeline](../tech/song-pipeline.md): the song list for the next start is only in the Cache API, for a phone too; `allSongPages` reads lists of more than 10,000 songs; the companion server compresses JSON below `/api/`. Code outside `docs/` changed.
- Decision: the Cache API instead of IndexedDB, because the host's copy was there already. A page on `http://<LAN-IP>` has none and waits for the server; phones cannot join a room there anyway (ADR-0016).
- Decision: the next page is asked for when a page is exactly full, not by `X-Total-Count`: the phone link passes on no headers, and a host answers with its whole list.

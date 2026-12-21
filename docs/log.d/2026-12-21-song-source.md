## 2026-12-21 — downloads store the song's source in `song.json` (agent)

- `tech/song-pipeline.md` §4: new `source: { usdbId?, youtubeUrl? }` in `song.json`, written by a finished download and returned with the song (maintainer decision 2026-12-21 on the "played tonight" recipes of ADR-0015).
- `adr/0015-two-host-devices.md`: open point 2 answered. `tech/sync-protocol.md` and `tasks/TWO-HOSTS.md`: recipes name the stored USDB id (`usdb` source) for downloaded songs.

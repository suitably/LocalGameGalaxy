## 2026-12-31 — A library pull adds stems to a song that is already there (Claude Code)

- [server-security](../tech/server-security.md) §3b: per-file merge, the `differs` state, how stem headers are written and when stems are left out. [TWO-HOSTS](../tasks/TWO-HOSTS.md) slice 8 note. Code outside `docs/` changed (`server/src/plugins/share`, the pull list in settings). Review: only the exact song id matches, stem headers need the same recording, a `song.json` with another id and files for a game with another definition are left out, and a `.txt` that is not UTF-8 is not rewritten.

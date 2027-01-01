## 2027-01-01 — No requests without a companion server, #2598 (Claude Code)

- [persistence](../tech/persistence.md), [webrtc-signaling](../tech/webrtc-signaling.md), [melodiq-architecture](../tech/melodiq-architecture.md): `companionConnection()` answers which server a device uses; callers that load data ask it instead of `isHelperActive()` plus `getHelperUrl()`. The delegate `storage.isHelperActive()` is gone. Code outside `docs/` changed.
- Decision: without a server Melodiq hides the online search, which had nothing to answer it, and its empty library offers a folder and the server setup.
- Unchanged: the tracker address derived from the default (`ws://localhost:8000`) stays for local pages, where development uses it; hosted pages already drop it. The sections of the server settings are shown only for a server that answered and keep their own check.
- A phone without a server of its own keeps its favourites and playlists with its host, also when the host names its server `localhost`; a host without a server answers what only a server can do with 503, never with an empty success.

## 2026-12-26 — The multiplayer harness finds Gartic Phone's prompt and the way back again (agent)

- `owner-checks.md`: the failure and the "back to lobby" SKIPs of the 2026-11-22 run came from `scripts/e2e/webrtc-multiplayer.mjs`, not from the app (#2176).
- Cause: the address is the game's before its page has loaded, so "the first text field" was the lobby's name field. The way back is the header arrow today, and "End game for everyone" asks first.

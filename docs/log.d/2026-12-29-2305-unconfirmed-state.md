## 2026-12-29 — an unconfirmed state of a game over days is not repeated by mqtt.js (Claude Code)

- `tech/sync-protocol.md`: when a broker connection closes, mailboxes with a `leaveMissedTo` listener take unconfirmed states out of mqtt.js and count them as missed (#2305); when `publish` resolves; what happens when the game is closed meanwhile, and the remaining gap.

## 2026-12-28 — a broker that comes back gets no old state of a game over days (Claude Code)

- `tech/sync-protocol.md`: `LastStatePublisher` instead of the mailbox decides what a broker that was away gets (`leaveMissedTo`): the stored state, after catching up again (#2274). Leaving GuessArt ends the subscriptions of its list.

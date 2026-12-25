## 2026-12-25 — the mailbox handles messages in order (agent)

- `tech/sync-protocol.md` §2: one message of a channel after the other, and what that asks of listeners (#1489).
- Code changed: new `src/lib/keyedQueue.ts`, `src/modules/sync/{MqttMailboxService,useMultiChannelSync}.ts`, `src/games/guessart/hooks/{useGuessArtGame,useGuessArtLobby}.ts` (notifications no longer hold up the next state), new test `MqttMailboxService.order.test.ts`.

## 2026-12-31 — Room messages without a number are dropped (Claude Code)

- [ADR-0009](../adr/0009-mqtt-end-to-end-encryption.md) decision 7, [sync-protocol](../tech/sync-protocol.md) §2: a message without a `number` is only taken when the mailbox retains it (#2225); the one release that accepted the others was v1.7.0. The plaintext fallback (decision 4) stays until #2520, which also has to tell players of an old game to share it again; its point in [owner-checks](../owner-checks.md) is replaced by that issue. Code outside `docs/` changed (`src/modules/sync/MqttMailboxService.ts`).

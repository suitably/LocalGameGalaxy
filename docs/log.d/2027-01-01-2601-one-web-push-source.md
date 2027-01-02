## 2027-01-01 — one Web Push source for app worker and relay, #2601 (Claude Code)

- [sync-protocol](../tech/sync-protocol.md) §5, [architecture](../tech/architecture.md): the upper part of the relay's `webpush.ts` is generated from `cloudflare/webPush.ts`; both senders send `Urgency: high`. Code outside `docs/` changed.
- Decision: the relay's own parts (key pair in KV, app links) stay in `webpush.ts` below the generated code. A third file in the folder would break existing clones, whose sync workflow fetches only `worker.ts` and `webpush.ts`.
- Decision: the relay writes a push service's reason for refusing only to its log (`wrangler tail`). Anybody may call `/notify`, and the text can name a player's subscription.
- Not verified: how much earlier a notification arrives on a real phone.

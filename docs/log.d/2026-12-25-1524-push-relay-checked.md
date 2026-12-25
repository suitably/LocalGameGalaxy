## 2026-12-25 — the push relay is checked before its deployment (agent)

- `workflows/ci-cd-pipelines.md`: `deploy-push-relay.yml` type-checks and tests the relay first (#1524, #1611).
- Code changed: `server/cloudflare-push-relay/{worker,webpush}.ts` (types only) and its new `tsconfig.json`, tests `src/lib/push/{pushRelayCrypto,pushRelayWorker}.test.ts`.

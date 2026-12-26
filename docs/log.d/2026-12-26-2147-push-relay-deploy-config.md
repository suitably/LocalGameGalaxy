## 2026-12-26 — the push relay deployment names its wrangler configuration (agent)

- `workflows/ci-cd-pipelines.md`: new section on `deploy-push-relay.yml`: `--config wrangler.toml`, the dry run in `verify`, the check of the deployed relay, the warning without VAPID keys (#2147).
- `tech/deployment.md`: the deploy command of the push relay worker.
- Code changed: `.github/workflows/deploy-push-relay.yml`, the commands in `server/cloudflare-push-relay/{README.md,wrangler.toml}` and `src/components/push/CloudflareWorkerGuideAccordion.tsx`, test `scripts/lib/push-relay-deploy.test.mjs`.

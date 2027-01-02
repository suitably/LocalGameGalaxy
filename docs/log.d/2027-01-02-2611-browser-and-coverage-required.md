## 2027-01-02 — Browser tests and coverage are required before a deploy, #2611 (Claude Code)

- [pipeline-quality-gates](../tech/pipeline-quality-gates.md), [testing-guide](../tech/testing-guide.md), [ci-cd-pipelines](../workflows/ci-cd-pipelines.md), [deployment](../tech/deployment.md): `e2e-smoke` and `coverage-ratchet` are in the `needs` of `ci-ok`; `e2e:csp` and `e2e:app-update` run in CI; the coverage ratchet also holds `src/lib/` and `src/modules/`.
- Decision: the unit tests run once, with coverage, in three shards, instead of a second job that runs them all again. The merged report lists the same lines as an unsharded run.
- Decision: the two added browser tests are required at once; they use only local servers and passed every repeated run.
- Decision: `test:coverage` gives each test 15 seconds instead of 5. Measuring slows tests that compute a lot; the job failed on `main` that way, which would now stop a merge.
- `deadcode-ratchet` stays informational (#841).

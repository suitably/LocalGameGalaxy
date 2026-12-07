## 2026-12-07 — Stay on Capacitor 8 (agent)

- `workflows/ci-cd-pipelines.md` (Runner and tool pinning): Dependabot ignores semver-major updates of `@capacitor/*` and the other ignored packages; the Capacitor 9 migration is planned in #965 (#946).
- `owner-checks.md` (#917): `main` is back on `@capacitor/cli` 8 (#946), so the old "cli 9 breaks `cap sync android`" note is gone.

## 2026-12-11 — Melodiq consistency cleanup documented (agent)

- `tech/melodiq-architecture.md`: §2.1 (settings descriptor table, reset keeps the helper, `clientRoles`, `useProfiles`), §2.2 (TV handover, scoring and passive results, window events), §2.12 (`SongBrowseList`, singers cannot select in library tabs), §2.13 (singers: shared UI, permissions derived from the host rule, optimistic overlay on top of the one `participants.*` path), §3 (new open points).
- `open-questions.md`: Q27, TV ignores mini player pause/resume/next (maintainer decision).
- Code outside `docs/` changed too: unused Melodiq i18n keys and inline `t()` defaults removed, latency calibrator keys added.

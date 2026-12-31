## 2026-12-28 — The install banner stays closed (Claude Code)

- [persistence](../tech/persistence.md), [architecture](../tech/architecture.md): `PWA_BANNER_DISMISSED` is kept in `localStorage`, new row for the shared install offer (#2205). Code outside `docs/` changed (`src/lib/installPrompt.ts`, `src/hooks/usePWAInstall.ts`, `src/components/pwa/`, `src/features/settings/`, locales).

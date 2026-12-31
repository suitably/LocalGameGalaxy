## 2026-12-27 — Desktop host app for Windows, macOS and Linux (agent)

- New [ADR-0018](/adr/0018-desktop-host-app.md) (proposed; Q51 in the open questions), [tech/desktop-host-app](/tech/desktop-host-app.md), [tasks/DESKTOP-HOST-APP](/tasks/DESKTOP-HOST-APP.md): Go app in `desktop/` that runs the companion server, with tray icon and control page.
- [ci-cd-pipelines](/workflows/ci-cd-pipelines.md): workflow `desktop-app.yml`, release jobs `build-desktop-apps` and `publish-desktop-apps`; [deployment](/tech/deployment.md) §1 and §4c link to it; [dependencies](/tech/dependencies.md): what the packages contain.
- AGENTS.md: one line for `desktop/`.
- Code changed outside `docs/`: `desktop/`, `.github/workflows/`, `scripts/pipeline/smoke-desktop-app.sh`, `listener/notices.sh` (takes another module folder).

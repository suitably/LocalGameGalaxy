## 2026-12-31 — macOS arm64 files are attached also before the Intel ones (Claude Code)

- [ci-cd-pipelines](/workflows/ci-cd-pipelines.md): `macos-arm64.mjs attach` does not ask for the Intel files (#2513). Code outside `docs/` changed (`scripts/macos-arm64.mjs`, `scripts/lib/macos-arm64.mjs`).
- [desktop-host-app](/tech/desktop-host-app.md) §5: `build.sh` repeats a failed `hdiutil create` and shows its message (#2513). Code outside `docs/` changed (`desktop/packaging/build.sh`).

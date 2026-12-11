## 2026-12-11 — Linux host app Ludus, slice 1 (agent)

- New `adr/0012-linux-host-app.md`: GTK app in `linux/` manages the companion server; no native rewrite, no WebKitGTK view (no WebRTC, probe result recorded); kept in this repository.
- New `tech/linux-host-app.md`: server process, per-run master token, log redaction, pairing, files, run and test.
- New `tasks/LINUX-HOST-APP.md`: Flatpak, release channel, phone checks and later slices, including the Android variant.
- Index rows in `index.md`, `tech/index.md`, `adr/index.md`, `tasks/index.md`.

@../../phosh-toolkit/agents/core.md
@../../phosh-toolkit/agents/gtk-app.md

# Ludus ("Party Games")

GTK4/libadwaita app for Phosh phones that hosts Nexumia by running the
companion server (`../server`) on the phone. App id `de.nexumia.Ludus`,
visible name **Party Games** (chosen by the owner on 2026-12-11).

- This app lives inside `suitably/LocalGameGalaxy`, not in its own
  repository ([ADR-0012](../docs/adr/0012-linux-host-app.md)). The
  toolkit checkout is expected next to the repository
  (`../../phosh-toolkit` from here).
- Knowledge lives in the repository's `docs/`, not in `linux/docs/`:
  [linux-host-app](../docs/tech/linux-host-app.md); open work in
  [the task spec](../docs/tasks/LINUX-HOST-APP.md). The repository's
  [AGENTS.md](../AGENTS.md) rules for docs, commits and secrets apply.
- The games are **not** rewritten in GTK and not shown in a WebKitGTK
  view: WebKitGTK has no WebRTC, which Melodiq needs (ADR-0012). The
  app manages the server; the game runs in the browser.
- Never log, print or store the server's master token; every log line
  passes `ludus/server/output.py` `redact`.
- Tests: `PHOSH_TOOLKIT=<toolkit checkout> /usr/bin/python3 -m pytest -q linux/tests`
  (the distribution Python that has PyGObject).
- Releases: tags `ludus-v<version>` and fragments in `linux/changelog.d/`,
  not the repository's root `changelog.d/` (that is the Nexumia
  changelog); [linux-host-app §7](../docs/tech/linux-host-app.md).

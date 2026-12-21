## 2026-12-21 — play mode names say connected or not (agent)

- `tech/tabletop-engine.md` ("Spieltisch (lobby)"): the two play-mode names are now **Auf diesem Gerät** (no connection, pass and play) and **Gemeinsamer Raum** (each player on their own device, joined by QR code or link).
- Locale values changed in `public/locales/{de,en}/translation.json` (`games.tabletop.mode_shared_device*`, `games.tabletop.mode_own_devices*`, `hub.filter.own_devices`); keys unchanged. Text only, no behaviour change (#1176).

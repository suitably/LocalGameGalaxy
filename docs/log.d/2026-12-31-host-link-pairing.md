## 2026-12-31 — Mutual TLS between paired hosts, slice 2: pairing (claude-code)

- [TWO-HOSTS](../tasks/TWO-HOSTS.md) §D: slice 2 built, slice 3 corrected (link port not stored, `/api/share/link` to remove).
- [ADR-0015](../adr/0015-two-host-devices.md) decision 4 and [server-security §3b/§3c](../tech/server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment) describe the fingerprint exchange, the check code and the trust entries; [linux-host-app](../tech/linux-host-app.md) §1c the phone's screens.
- Code changed in `server/`, `src/` and `linux/`.

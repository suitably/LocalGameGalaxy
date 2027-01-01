## 2026-12-31 — Paired hosts talk only over the TLS port (claude-code)

- [server-security](tech/server-security.md): remembered devices without a bearer secret, routes of port 47801, addresses, reaching a host from outside.
- [ADR-0015](adr/0015-two-host-devices.md), [TWO-HOSTS](tasks/TWO-HOSTS.md) slice 3, persistence, host app and server operation pages.
- After a security review of the pull request: pairing is confirmed on both devices and remembered only by choice, limits on the TLS port and on answers, revoking closes connections.
- After a second security review: pulled `.txt` files are checked, headers never leave the song folder, limits on copies and requests to other hosts.

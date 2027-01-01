## 2026-12-31 — Mutual TLS between paired hosts, slice 1 (claude-code)

- [ADR-0015](../adr/0015-two-host-devices.md): decision 4 amended by maintainer instruction (paired hosts talk over mutual TLS with pinned keys).
- [TWO-HOSTS](../tasks/TWO-HOSTS.md) §D plans the three slices; [server-security §3c](../tech/server-security.md#3c-host-link-the-tls-port-for-paired-hosts-adr-0015-amendment) describes the new port; [server runbook](../operations/server-runbook.md) and [deployment](../tech/deployment.md) list it.
- Code changed in `server/`.

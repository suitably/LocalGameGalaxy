## 2026-12-31 — Vocal separation on another of the owner's hosts (claude-code)

- [ADR-0015](../adr/0015-two-host-devices.md): decision 4 extended by maintainer decision with grant scope `process`.
- [server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7) (routes, limits, tests), [persistence §3](../tech/persistence.md#3-companion-server-files), [song-pipeline §2](../tech/song-pipeline.md), [linux-host-app §1a](../tech/linux-host-app.md), [TWO-HOSTS](../tasks/TWO-HOSTS.md) updated.
- Review of #2531: [server-security §3b](../tech/server-security.md#3b-library-share-for-one-other-device-adr-0015-two-hosts-slice-7) now says that a device that connects again keeps its session token, and how long one upload may take.

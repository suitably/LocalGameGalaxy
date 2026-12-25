en: **Melodiq:** your phone guests no longer receive the key of your companion server when they connect.
de: **Melodiq:** Gäste-Handys erhalten beim Verbinden nicht mehr den Schlüssel deines Companion-Servers.

- **Melodiq: the host's companion token stays on the host** (#1735): `helper_config` (the reply to `helper_config.get` and the broadcast) carries only the server URL. Phones never used the token; their requests run on the host.

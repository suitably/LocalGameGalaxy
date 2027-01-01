en: Your paired hosts now talk over an encrypted connection. Pair devices added earlier once more.
de: Gekoppelte Hosts verbinden sich jetzt verschlüsselt. Kopple früher hinzugefügte Geräte einmal neu.

- **Paired hosts over TLS:** copying, streaming and separation between your own hosts now run over the encrypted port `47801` with pinned keys, also over a VPN or a forwarded port. The lasting secret and `POST /api/share/link`, `/session` and `/host` are removed. Hosts paired before must be paired again; publish TCP 47801 for a host in Docker.

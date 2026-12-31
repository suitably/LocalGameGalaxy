en: **Melodiq:** the download list works again once the server key is corrected, without reloading the app.
de: **Melodiq:** Die Download-Liste läuft wieder, sobald der Server-Schlüssel stimmt, ohne die App neu zu laden.

- **Melodiq: download list after a refused key** (#2266): the app stops asking the server for its download and separation jobs when it answers `401` or `403`. It now asks again as soon as the server address, key or switch changes (settings, pairing, setup link); before, only a reload helped, and a song downloaded meanwhile stayed "downloading" in the queue.

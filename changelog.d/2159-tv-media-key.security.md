en: **Melodiq:** a TV that joins your party no longer receives the key of your companion server.
de: **Melodiq:** Ein Fernseher in deiner Party erhält den Schlüssel deines Companion-Servers nicht mehr.

- **Melodiq: no TV screen gets the host's companion key** (#2159): `PLAY_SONG` carries the server's media URLs only to screens with the host's pass, with a key that opens only `/media` (new route `POST /api/media-key`). Other screens, and all screens with an older server, get audio and video over the data channel.

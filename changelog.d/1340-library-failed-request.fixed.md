en: **Melodiq:** a dropped connection no longer undoes playlist changes made on another device.
de: **Melodiq:** Ein Verbindungsabbruch macht Playlist-Änderungen anderer Geräte nicht mehr rückgängig.

- **Melodiq: a failed request no longer undoes another device's change to favourites or playlists** (#1340): after any failure the app sent the whole list, so a song added on another device at that moment could be lost. It now does so only with a companion server too old to change single songs. A request without an answer ends after 15 seconds, so later changes are still saved. A playlist change that was not saved now says so.

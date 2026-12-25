en: **Melodiq:** favourites and playlists on the server are no longer lost after a crash while saving.
de: **Melodiq:** Favoriten und Playlists auf dem Server gehen bei einem Absturz nicht mehr verloren.

- **Companion server: a damaged `melodiq-library.json` is kept** (#1744, #1493): it is renamed to `melodiq-library.json.broken-<time>` and logged instead of being overwritten with an empty library; a file that cannot be read for a moment is not replaced at all, and a crash while saving leaves the old file.

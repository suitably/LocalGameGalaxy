en: The Docker image of the companion server no longer runs as root.
de: Das Docker-Image des Companion-Servers läuft nicht mehr als root.

- **Server image: no root at run time** (#1473): the server, yt-dlp, ffmpeg, Python and the room listener run as the owner of the config folder, else of the library, else as uid 1000. On the first start the container gives root's files in the mounted folders to that user; files of other users keep their owner. With `user:` in the compose file nothing is changed. `cap_drop: [ALL]` now needs `user:`, and with host networking `PORT` must be 1024 or higher ([runbook](docs/operations/server-runbook.md#user-and-file-ownership-in-docker)).

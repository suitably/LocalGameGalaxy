en: Song downloads on your server only accept YouTube videos, so guests cannot reach your home network with them.
de: Song-Downloads auf deinem Server nehmen nur YouTube-Videos an; Gäste erreichen so nicht dein Heimnetz.

- **Song downloads fetch YouTube videos only** (#2192): `POST /api/usdb/download` passed any `http(s)` address to yt-dlp, so a guest key could make the server read itself or devices in the owner's network. The server now takes only addresses that name a YouTube video, gives yt-dlp an address rebuilt from the video id, checks saved jobs the same way and says why it refused a job. Links to other video sites no longer work.

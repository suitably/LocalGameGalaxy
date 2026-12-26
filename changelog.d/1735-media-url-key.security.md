en: **Melodiq:** song lists and the queue no longer hand your companion server's key to guest phones.
de: **Melodiq:** Songlisten und Warteschlange geben Gäste-Handys den Schlüssel deines Companion-Servers nicht mehr.

- **Melodiq: no media URL with the host's key reaches a phone** (#1735): the server's `/media?…&token=` URLs (cover, video, audio, scores) are left out of every `api_response` and of the queue room state. A phone asks the host for the cover of a song that is on screen (`GET /api/songs/<id>?cover=1`) and gets a small thumbnail.

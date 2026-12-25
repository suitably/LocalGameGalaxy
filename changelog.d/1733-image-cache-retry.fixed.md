en: **Game Table:** images missed because of a bad connection are loaded again within minutes.
de: **Spieltisch:** Bilder, die wegen schlechter Verbindung fehlten, werden nach Minuten erneut geladen.

- **Game Table: images of imported games are retried sooner** (#1733): a dropped connection, a rate limit or a server error no longer keeps an image out of the offline copy for seven days. It is tried again after ten minutes, then less and less often; only an image that its host no longer has waits a week.

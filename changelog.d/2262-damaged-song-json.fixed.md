en: **Melodiq Notes:** your server no longer overwrites score names and part settings when a song's file is damaged.
de: **Melodiq Notes:** Eine beschädigte Songdatei kostet auf deinem Server keine Namen und Einstellungen mehr.

- **Companion server: a damaged `song.json` is left as it is** (#2262): a typo or a read error counted as "no file", so the next start wrote a new one over it, and title, score names, part settings and the song's id were lost. The server now logs the file and the reason, lists the song by its folder name and keeps its id where the file still shows it. Changes to the song are refused with a message that names the file until it is repaired or removed.

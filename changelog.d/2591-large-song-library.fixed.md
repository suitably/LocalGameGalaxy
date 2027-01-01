en: **Melodiq:** large song libraries are listed completely and no longer bring up a wrong storage warning.
de: **Melodiq:** Große Songbibliotheken erscheinen vollständig und ohne die falsche Warnung vor vollem Speicher.

- **Large song libraries** (#2591): the song list kept for the next start moved from `localStorage`, where about 4,600 songs filled all the room, to the Cache API. The app asks the companion server for further pages of the list, and the server compresses its JSON answers.

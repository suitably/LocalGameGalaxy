en: **Melodiq:** older song files show their umlauts, play their sound and keep both when the song is changed.
de: **Melodiq:** Ältere Songdateien zeigen ihre Umlaute, haben Ton und behalten beides, wenn der Song geändert wird.

- **Companion server: song texts in Windows-1252** (#2604): a karaoke `.txt` that is not UTF-8 is read as Windows-1252 (or Windows-1250 when `#ENCODING` says so). Its title, artist and lyrics were shown with `�` and its recording was not found when the name has an umlaut; the first change, such as a video upload or a vocal separation, wrote the damage into the file. The file is UTF-8 after its first change. Favourites, playlists and scores follow the song to its new id. Files that are damaged already cannot be repaired.

en: **Melodiq:** older song files on the device show their umlauts, and no song plays another one's recording.
de: **Melodiq:** Ältere Songdateien auf dem Gerät zeigen Umlaute richtig, und kein Song spielt mehr eine fremde Aufnahme.

- **Songs and scores that are not UTF-8** (#2605): a karaoke `.txt` in Windows-1252, MIDI lyrics in Latin-1 and MusicXML in UTF-16 are read correctly. When the recording a song names is missing, Melodiq takes another audio file only if it is the only one in the folder and no other song there names it; otherwise the song says that it has no audio. File names with umlauts copied from a Mac are found.

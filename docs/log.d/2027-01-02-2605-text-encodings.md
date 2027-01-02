## 2027-01-02 — Song texts and scores that are not UTF-8, #2605 (Claude Code)

- [melodiq-architecture](../tech/melodiq-architecture.md) §2.11: how the library scan decodes a `.txt` and which file it takes when the named recording is missing. [melodiq-notes-architecture](../tech/melodiq-notes-architecture.md) §5: `decodeText` for MusicXML and MIDI. Code outside `docs/` changed.
- Decision: MIDI track names go through `decodeText` too, so that UTF-8 names are read like UTF-8 lyrics.
- Decision: the XML declaration loses its `encoding`, as the text is kept and exported as UTF-8.
- Decision: a song without an `#MP3` / `#AUDIO` header still takes the first audio file of its folder, as before.

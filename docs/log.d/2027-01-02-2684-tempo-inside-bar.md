## 2027-01-02 — Melodiq Notes: tempo changes inside a bar, #2684 (Claude Code)

- [melodiq-notes-architecture](../tech/melodiq-notes-architecture.md): `readTempoMarks` in `src/modules/music-score/musicXmlTempo.ts` reads all `<sound tempo>` marks of a bar with their place; `readBars` no longer reads the tempo.
- Decision: a bare `<offset>` moves the tempo mark. The MusicXML 4.0 schema says it moves only the text unless `sound="yes"`, but MuseScore (`exportxml.cpp`, v4.4.0, `tempoText`) writes the real place of a tempo text as a bare `<offset>`. An explicit `sound="no"` is followed.
- Code outside `docs/` changed.

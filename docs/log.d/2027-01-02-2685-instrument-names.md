## 2027-01-02 — Instrument guess of imported parts, #2685 (Claude Code)

- [melodiq-notes-architecture](../tech/melodiq-notes-architecture.md): how `guessInstrument` weighs name, lyrics and MIDI program.
- Decision: lyrics do not turn a "Bass" with a bass program (GM 33–40) into a voice, because a MIDI file with a single track puts its lyrics on every part.
- Code outside `docs/` changed.

## 2027-01-02 — Duet lines for both singers (`P 3`), #2686 (Claude Code)

- [melodiq-architecture](../tech/melodiq-architecture.md), [data-models](../tech/data-models.md): `P 3` lines of an UltraStar `.txt` go to both singers.
- Source: [`USong.pas` of UltraStar Deluxe v2020.4.0](https://github.com/UltraStar-Deluxe/USDX/blob/v2020.4.0/src/base/USong.pas) (`TSong.LoadSong`) adds these notes to both tracks; the current version rejects `P 3`. The format page at usdx.eu could not be opened from the cloud session (host blocked).
- Decision: a file that names a third singer or marks a fourth keeps `P 3` as a singer of its own.
- [server-security](../tech/server-security.md): `#P3` / `#DUETSINGERP3` belong to the lyrics one host takes from another, because they decide whose the `P 3` lines are. They count in `lyricsKey` only when set, so all other songs keep their key.
- Code outside `docs/` changed.

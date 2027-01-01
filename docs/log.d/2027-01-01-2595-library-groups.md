## 2027-01-01 — Song library: only the visible rows are drawn, #2595 (Claude Code)

- [architecture](../tech/architecture.md), [melodiq-architecture](../tech/melodiq-architecture.md), [melodiq-notes-architecture](../tech/melodiq-notes-architecture.md): `VirtualRows` for Artists, Albums, Favourites and the playlists of Melodiq Notes; the search goes through `useDeferredValue`. Code outside `docs/` changed.
- Measured once per action on the production build in Chromium at 390 × 844, CPU slowed 4×, 3,000 songs by 1,200 artists: one typed letter in Artists blocks for 75 to 85 ms instead of 836 to 874 ms, opening Artists 155 ms instead of 1,406 ms; the page has 413 elements instead of 7,518. No real phone.
- Decision: a group opens and closes without the height animation. Virtuoso corrects the scroll position for every height that changes just after a scroll upwards, so an animated height moved the tapped row off the screen. Browsers' own scroll anchoring does not help, Virtuoso turns it off.
- Decision: the songs of the open group are all drawn. Only one group is open, and few artists have hundreds of songs.

en: **Home page:** the area you picked, or "With a shared room", is still picked when you come back from a game.
de: **Startseite:** Der gewählte Bereich oder „Mit gemeinsamem Raum“ ist noch gewählt, wenn du aus einem Spiel zurückkommst.

- **The hub keeps its filter while the app runs** (#2259): area and "With a shared room" were state of the hub, which unmounts when a game opens, so it came back with all areas at a scroll position of the filtered list. The filter and the sideways position of its row are kept in memory; a fresh start shows all areas. Back and forward open the hub at its last position instead of the one of the history entry, which may belong to another filter.

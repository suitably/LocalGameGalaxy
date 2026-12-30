en: **Start screens:** cards keep width, distance and corners from game to game; the settings have a narrower margin.
de: **Startseiten:** Karten behalten von Spiel zu Spiel Breite, Abstand und Ecken; die Einstellungen haben weniger Rand.

- **One column for the start screens** (#2377): `SetupLayout` owns width (600 px with the page margin), the first distance (16 / 24 px) and the gap (24 px) in Whisperword, Imposter, Draw Pot, GuessArt, Werewolf, Card game scores, Storyteller and the card games of the Game Table, also in a room; cards of Draw Pot and the Game Table have 20 px corners; settings cards have 16 / 24 px padding and no extra page margin. The browser smoke test measures it (`setupScreens.mjs`).

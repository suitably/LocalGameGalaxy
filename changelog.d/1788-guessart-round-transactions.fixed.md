en: **GuessArt over days:** a game no longer gets stuck when two phones entered the right word.
de: **GuessArt über Tage:** Kein Hänger mehr, wenn zwei Handys das richtige Wort eingegeben haben.

- **GuessArt: a game and its rounds are stored together** (#1758, #1788): creating a game, a right guess, importing a state and deleting a game are one IndexedDB transaction each, so an interruption leaves no game without its round. An imported round takes the place of the stored one with the same number, also when the other phone gave it another id.

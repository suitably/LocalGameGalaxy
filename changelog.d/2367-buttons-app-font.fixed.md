en: **Games:** Keys, numbers and cards you tap now use the app's own font on every device.
de: **Spiele:** Tasten, Zahlen und Karten zum Antippen haben jetzt auf jedem Gerät die Schrift der App.

- **Buttons in games use the app's font** (#2367): browsers do not let a `<button>` inherit the font, so every bare `ButtonBase` (Word Guess keys, Color Rows numbers, Dice Grid number bar and picker, playing cards one can tap) was drawn in Arial or its substitute. The theme now lets them inherit it. The suits on playing cards all come from one font, on the table and in the hand.

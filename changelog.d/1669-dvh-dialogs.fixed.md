en: **Dialogs on phones:** round history, word lists and stories fit the screen with the address bar shown.
de: **Dialoge auf dem Handy:** Rundenverlauf, Wortlisten und Geschichten passen auch mit Adressleiste ins Bild.

- **Dialogs and lists sized in `dvh`** (#1669): five dialogs and lists of Draw & Guess, Storyteller and Melodiq and the video background used `vh`, which on phones is taller than the visible area. `check:architecture` now rejects every `vh` size, not only `100vh`.

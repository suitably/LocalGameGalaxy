en: **Saved games:** saving and loading keep working after the app was in the background for a while.
de: **Gespeicherte Spiele:** Speichern und Laden klappt auch, nachdem die App länger im Hintergrund war.

- **Saved games survive a closed database connection** (#1578): when the browser closes the IndexedDB connection of Draw & Guess, Storyteller or the game table, the next access opens a new one instead of failing until the app is reloaded. An upgrade blocked by another tab ends with an error instead of waiting for ever.

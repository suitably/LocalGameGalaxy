en: **Storage full:** the app now says when a table, an edited game, a story or a score cannot be saved.
de: **Speicher voll:** Die App sagt jetzt, wenn Tisch, Spiel, Geschichte oder Punkte nicht gespeichert werden.

- **Failed IndexedDB writes are no longer silent** (#2264): the autosave of a running table and a Melodiq score that is not stored bring up the storage warning. The tabletop game editor stays open with the edits and the reason until the game is stored. Starting, sending and finishing a story show a toast; the text stays, and a time attack turn whose time ran out can be sent again.

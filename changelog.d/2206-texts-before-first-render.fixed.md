en: **Slow connection:** the first visit waits for the texts and offers "Try again" if they do not load.
de: **Langsame Verbindung:** Der erste Besuch wartet auf die Texte und bietet sonst „Erneut versuchen“ an.

- **First visit on a slow connection** (#2206): the app drew its screens before the text file had arrived and showed raw keys (`hub.categories.all`) for seconds, for good when the file failed to load. It now shows the Nexumia mark until the texts of the current language are here, retries a failed request, and then offers "Try again" in both languages. The other language loads after the first screen.

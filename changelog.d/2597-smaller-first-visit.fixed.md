en: **First visit:** the app downloads only half as much in the background until it works offline.
de: **Erster Besuch:** Die App lädt im Hintergrund nur noch halb so viel, bis sie offline läuft.

- **Smaller precache** (#2597): 14.0 to 7.7 MB (4.7 to 2.7 MB gzipped). Mermaid is no longer in the build, so the drawing canvas keeps pasted Mermaid text as text and its menu no longer offers to turn it into a diagram. Excalidraw's font subsetting and its languages other than German and English are cached on first use. `npm run check:precache-size` guards the size in CI.

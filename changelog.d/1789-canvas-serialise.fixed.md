en: **Drawing:** strokes no longer lag more and more as a drawing gets detailed (GuessArt, Drawing Telephone).
de: **Zeichnen:** Striche hängen bei detailreichen Bildern nicht mehr hinterher (GuessArt, Zeichen-Stille-Post).

- **Drawing canvas: no serialising while drawing** (#1789): the whole scene, inserted images included, was turned into a string for every point of a stroke, only to be compared later. It is serialised when it is compared or submitted.

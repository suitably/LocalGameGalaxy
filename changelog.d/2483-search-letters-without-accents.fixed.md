en: **Song search:** "Royksopp" finds "Røyksopp" and "Strasse" finds "Straße".
de: **Songsuche:** „Royksopp“ findet „Røyksopp“ und „Strasse“ findet „Straße“.

- **Song search ignores letters like ß and ø** (#2483): every search that uses `queryMatcher` and `GET /api/songs?search=` treat ß, æ, œ, ø, ł and đ as ss, ae, oe, o, l and d, as they already did with accents. Melodiq Notes therefore also takes "Straße" and "Strasse" by the same artist for the same song when it looks for the folder of a score.

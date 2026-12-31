en: **TuneTrace:** when you add a card, a photo of its back can fill in title, artist and year.
de: **TuneTrace:** Beim Hinzufügen einer Karte kann ein Foto der Rückseite Titel, Interpret und Jahr ausfüllen.

- **TuneTrace, read from card** (#2496): "Read from card" in the form for a new card takes a photo and fills in title, artist and year, as a proposal to check; "Swap title and artist" corrects a wrong guess, and nothing is saved by itself. The photo is read on the device with Tesseract (WebAssembly) and neither stored nor sent. The library and its language data (about 7 MB) come from our own site on first use and work offline afterwards; the Android app brings them along. Measured on synthetic photos: 85 % of the cards need no typing or a small fix.

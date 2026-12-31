en: **TuneTrace:** corrections in brand-new decks can be submitted while an earlier pull request is still open.
de: **TuneTrace:** Korrekturen in ganz neuen Kartensets lassen sich einreichen, auch wenn ein Pull Request noch offen ist.

- **TuneTrace, corrections in a new deck** (#2506): a corrected or added card in a deck that the collection got after the user's pull request was opened ended with "Not Found". The app now merges the collection's newest commit into that pull request first. When GitHub cannot do that, for example because of a conflict, the message says so and what to do instead.

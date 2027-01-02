## 2027-01-02 — GuessArt words in any script, #2608 (Claude Code)

- [architecture](../tech/architecture.md) §3.2: `replaceUnsplitLetters` of the song search text, which GuessArt's `normalize` now uses. Code outside `docs/` changed.
- Decision: a letter is what `isGuessChar` says, for the blanks, the hints and the comparison. Vowel signs of scripts like Devanagari and Thai count as letters, because without them the hint letters could not spell the word.
- Decision: the vowel points of Arabic and Hebrew are ignored, as writers usually leave them out and a guesser would not type them.

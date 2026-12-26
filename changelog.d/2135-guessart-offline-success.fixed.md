en: **GuessArt:** without internet, the success message appears right after the correct guess.
de: **GuessArt:** Ohne Internet erscheint die Erfolgsmeldung sofort nach dem richtigen Tipp.

- **GuessArt: moves do not wait for the internet** (#2135): without a reachable message broker, "Play over days" opened the success dialog 10 s after the right guess, and the hint button and **Done drawing** stayed busy as long. A word, drawing, guess or hint is now done once it is stored; publishing it and telling the next player go on in the background.

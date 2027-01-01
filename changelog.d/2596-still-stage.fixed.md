en: **Melodiq and Melodiq Notes** use less battery while a song is paused, not started or behind the song list.
de: **Melodiq und Melodiq Notes** brauchen weniger Akku, wenn ein Song pausiert, nicht läuft oder die Liste offen ist.

- **Melodiq, Melodiq Notes: a stage that stands still is no longer redrawn 60 times per second** (#2596): Melodiq Notes draws before the start and in a pause only when something changes (a played key, the sung pitch, a jump, a new size). Melodiq's pitch lanes do the same in a pause, and lanes and lyrics stop while the session is hidden behind the library; scoring, TV and phones go on. The pitch lanes draw at most two canvas pixels per CSS pixel, as the Notes stage does.

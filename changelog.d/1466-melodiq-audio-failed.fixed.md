en: **Melodiq:** if a song's audio cannot be loaded, the stage says so and offers to retry or go on.
de: **Melodiq:** Lässt sich der Ton eines Songs nicht laden, sagt die Bühne das: neu versuchen oder weiter.

- **Melodiq: a song whose audio fails no longer shows as playing** (#1466): when the source cannot be loaded or decoded (server gone, file missing, unknown format), the session stops instead of standing still as "playing", phones and TV are told the same, and a notice offers "Try again" (reloads and goes on at the same position) and the next song or exit. A TV whose audio failed too reloads it when the host goes on. A `play()` that a pause interrupted no longer counts as playing either.

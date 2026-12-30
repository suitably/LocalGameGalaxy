en: **Draw pot:** a faulty answer from another server no longer keeps the draw pot page from opening.
de: **Lostopf:** Eine fehlerhafte Antwort eines anderen Servers verhindert nicht mehr, dass sich der Lostopf öffnet.

- **Draw pot: answers of a pot server are checked** (#2352): the title and draws a server answered were stored unchecked, so one malformed answer from a server named by a link broke `/games/drawpot` on every visit; a host link did the same through the list of own pots. A malformed answer now counts as a failed server and nothing of it is stored; entries stored before that the page cannot show are skipped.

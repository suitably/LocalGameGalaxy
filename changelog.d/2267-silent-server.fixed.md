en: Song list, Game Table and draw pot now say so when the server does not answer, instead of loading forever.
de: Songliste, Spieltisch und Lostopf melden jetzt, wenn der Server nicht antwortet, statt endlos zu laden.

- **A server that accepts the connection but does not answer** (#2267): every request to the companion server and to the draw pot server now ends after 20 s of silence and shows the usual "not reachable" message. The limit counts silence, not the whole transfer, so a long answer over a slow connection still arrives, and uploads get time for their size. YouTube and USDB searches, copying a library, merging songs and the Notes library re-scan have longer limits. When creating a draw pot gets no answer, the message says that the pot may exist anyway.

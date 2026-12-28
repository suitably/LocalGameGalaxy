en: Scores, recordings, table saves and Workshop imports now say so when the server does not answer.
de: Noten, Aufnahmen, Spieltisch und Workshop-Importe melden jetzt, wenn der Server nicht antwortet.

- **Files from a server that accepts the connection but does not answer** (#2290): scores and recordings in Melodiq Notes, the images of a table that is saved on the server, Workshop imports, the files for a TV and the look at the start of an MP3 before it plays now end after 20 s of silence. The limit counts silence, so large files over a slow connection still load. Requests for which the server asks Steam have longer limits (50 s, the save file 170 s). A table's images load four at a time, and a Workshop import does not ask a silent server again for every further image.

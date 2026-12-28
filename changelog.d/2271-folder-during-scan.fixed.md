en: **Melodiq:** Picking another song folder while one is still being read now shows the songs of the new folder.
de: **Melodiq:** Wer beim Einlesen einen anderen Liederordner wählt, sieht jetzt die Lieder des neuen Ordners.

- **Melodiq: another song folder counts at once** (#2271): a folder picked while the last one was still being read got its name shown, but the songs of the old folder, and was not read until a refresh. The running scan is now stopped and the new folder is read; until then the list is empty instead of showing the old songs. Disconnecting a folder stops its scan too.

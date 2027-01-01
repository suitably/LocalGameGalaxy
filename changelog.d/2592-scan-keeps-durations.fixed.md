en: **Melodiq:** the server lists your songs sooner after a restart, also with a large library on a slow disk.
de: **Melodiq:** Der Server zeigt deine Songs nach einem Neustart schneller, auch bei vielen Songs auf langsamer Platte.

- **Companion server: a library scan no longer reads every MP3 again** (#2592): the length of each audio file is kept in `melodiq-durations.json` next to the config and read again only when the file has another size or date. MP3s without a length header had to be read completely in every scan, 5.3 GB for 1,000 songs. A video upload now reads only the folder of its song instead of the whole library.

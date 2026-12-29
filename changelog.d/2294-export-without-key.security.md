en: **Game Table:** an exported game file no longer contains your access key, and its images are in it.
de: **Spieltisch:** Eine exportierte Spieldatei enthält nicht mehr deinen Zugangsschlüssel, dafür ihre Bilder.

- **Game Table: no key in exported game files** (#2294): "Export as .json" and "Export as .pcio" of a game from a server folder wrote the addresses of its images with your server key into the file, and whoever got the file could use the server with it. The images themselves are now in the file, so it also works for people who cannot reach your server; images that cannot be loaded are named. If you gave such a file to others, consider replacing your key: one that was handed out stays valid until you delete it.

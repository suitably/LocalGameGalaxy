en: **Faster start:** the hub and most games no longer load the QR scanner before you scan.
de: **Schnellerer Start:** Startseite und die meisten Spiele laden den QR-Scanner erst, wenn du scannst.

- **QR scanner on demand** (#2594): `html5-qrcode` (366 KB) is its own chunk, loaded when the scan dialog opens, and no longer part of `lib-qrcode`. The dialog shows at once; if the scanner cannot be loaded it says so and offers "Try again". It stays in the precache, so scanning works offline.

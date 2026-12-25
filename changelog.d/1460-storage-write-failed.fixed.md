en: **Storage full:** the app now warns you when this device cannot save your progress.
de: **Speicher voll:** Die App warnt jetzt, wenn dieses Gerät deinen Fortschritt nicht speichern kann.

- **Storage: a failed write is no longer silent** (#1460): when the browser refuses a write (storage full or blocked), the app shows one warning toast per session and logs the key and the error; `storage.set`, `setJson` and their session variants return whether the value was stored. Values kept only in memory are found by `findKeysWithPrefix` and read back from session storage, and a failed chunk load no longer reloads without end when the reload guard cannot be stored.

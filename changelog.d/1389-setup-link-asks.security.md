en: **Server links:** a link or QR code now asks before it connects this device to another companion server.
de: **Server-Links:** Ein Link oder QR-Code fragt jetzt, bevor er dieses Gerät mit einem anderen Server verbindet.

- **Connection links ask first and keep the key private** (#1389, #1742, #1586): a link or scanned code no longer replaces the stored companion server unasked, and the key of the previous server is never sent to the new address. Addresses that are not http(s) are ignored on every path. New links carry address and key in the fragment, so the web host of the app does not see them; old links keep working. A draw pot link (`?server=`) no longer changes this device's server.

en: **Melodiq:** phones in your room can only do on your companion server what their role allows.
de: **Melodiq:** Handys im Raum können auf deinem Companion-Server nur noch, was ihre Rolle erlaubt.

- **Melodiq: the host checks what a phone asks the companion server for** (#1734): `api_request` ran any path, method and headers with the host's key. Now only the routes the phone UI uses pass, by the phone's role; deleting a song, vocal separation and video changes need an admin phone, downloads a queue manager. Deleting a song from an admin phone now reaches the server (the host answered it from its own list before).

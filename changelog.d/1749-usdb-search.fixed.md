en: **Song search online:** when USDB is down, Melodiq no longer sends you to the login settings.
de: **Online-Songsuche:** Ist USDB nicht erreichbar, schickt dich Melodiq nicht mehr zum Login.

- **USDB search: clear answers** (#1749): `GET /api/usdb/search` always returns `{ songs, totalResults, totalPages }`; a missing or refused USDB login is `409` with `code: "usdb_login_required"`, a failure of USDB itself `502`. Both were `500` with an English text the app had to recognise.

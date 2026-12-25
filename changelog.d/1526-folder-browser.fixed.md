en: **Server folders:** "Parent directory" works again when you pick a folder on the server.
de: **Server-Ordner:** „Übergeordneter Ordner“ geht wieder, wenn du einen Ordner auf dem Server wählst.

- **Companion server: folder picker** (#1526, #1607): `GET /api/browse` answered 403 for `..` and for a trailing slash inside the home and library folders. It resolves the path first now and answers 404 for a missing folder. The allow-list check, which never refused a path, is gone: the route needs management rights, which already allow any folder as a library.

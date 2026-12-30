en: **Draw pot:** a link to another server no longer gets, replaces or removes the host key of your own pot.
de: **Lostopf:** Ein Link zu einem anderen Server bekommt, ersetzt oder löscht nicht mehr den Host-Schlüssel deines Topfs.

- **Draw pot: hosted pots are kept per pot and server** (#2350): the list of hosted pots found an entry by its pot id alone, so a host link with the same id and another `?server=` sent the stored host key to that server, and the entry of the real pot could be replaced or removed there. A host link without `?server=` now always means the hosted app's pots. Stored lists open unchanged.

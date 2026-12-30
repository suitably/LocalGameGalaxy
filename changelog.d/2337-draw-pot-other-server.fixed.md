en: **Draw pot:** a link to another server no longer replaces the result you already drew.
de: **Lostopf:** Ein Link zu einem anderen Server ersetzt nicht mehr dein bereits gezogenes Ergebnis.

- **Draw pot: results are kept per pot and server** (#2337): the history found an entry by its pot id alone, so a link with the same id and another `?server=` showed the draws of the real pot and then replaced them, for good once that pot had expired. A participant link without `?server=` now always asks the hosted app's pots, also when another server's draws are stored for that id.

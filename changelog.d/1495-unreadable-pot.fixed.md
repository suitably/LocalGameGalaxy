en: **Draw pot:** a disk error on your server no longer deletes a running pot.
de: **Lostopf:** Ein Lesefehler auf deinem Server löscht keinen laufenden Topf mehr.

- **Draw pot on the companion server: a read error no longer deletes a pot** (#1495): the clean-up skips a file it cannot read, and requests answer 503 instead of "not found"; both are logged.

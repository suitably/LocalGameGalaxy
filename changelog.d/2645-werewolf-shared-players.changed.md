en: **Werewolf:** shows the players you entered in other games, so nobody types the names twice.
de: **Werwolf:** zeigt die Mitspieler aus den anderen Spielen, so tippt niemand die Namen doppelt ein.

- **Werewolf: same player list as the other games** (#2645): the setup on one device reads and writes the shared list (`LOCAL_ROSTER`) and starts with default names instead of an empty list. Names saved in Werewolf's own list are taken over while no shared list is stored; the old key is never written or deleted.

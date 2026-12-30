en: **Draw pot:** results marked as secret now stay secret from the host as well.
de: **Lostopf:** Geheime Ergebnisse bleiben jetzt auch vor dem Host geheim.

- **Draw pot: secret results stay secret from the host** (#2191): the host view contained the id of every participant, and that id is all the public view needs to show their draws. The host now gets a number per device ("Device 1") instead. In a pot whose contents participants do not see, the host's entry list also no longer strikes out what has been drawn. Update a companion server as well: the fix is in the server.

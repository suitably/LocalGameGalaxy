en: Hosts on your network show up in a list, and a paired host is found again at a new address.
de: Hosts im Netzwerk erscheinen in einer Liste, ein gekoppelter wird auch mit neuer Adresse gefunden.

- **Hosts find each other on the local network** (ADR-0015 decision 4): multicast DNS service discovery lists other hosts where an address is typed (web app and Ludus) and finds a paired host that got a new address. It only finds addresses; pairing and the pinned key are unchanged. The announcement can be switched off; `HOST_DISCOVERY=off` turns discovery off.

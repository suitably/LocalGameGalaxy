en: **Party room:** a short gap in the Wi-Fi no longer throws a directly connected guest out.
de: **Party-Raum:** Ein kurzer WLAN-Aussetzer wirft direkt verbundene Gäste nicht mehr hinaus.

- **Room listener: guests survive a short gap** (#1775): the listener ended a guest's connection after 10 s without a packet and then ignored its credentials for 60 s. It now waits until ICE gives up (about 35 s), so the same connection goes on after a Wi-Fi gap or a phone's nap. A guest that vanishes without closing is therefore reported as gone after about 35 s.

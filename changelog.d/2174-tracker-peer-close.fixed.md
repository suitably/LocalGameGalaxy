en: Phones that lose the host while they are still joining try the next way to it at once.
de: Handys, die beim Beitreten den Gastgeber verlieren, versuchen sofort den nächsten Weg zu ihm.

- **Phone connections: signaling channels report their end** (#2174): the `close` correction for `@thaunknown/simple-peer` (`src/lib/webrtc/rtcPeer.ts`) now covers the peers `bittorrent-tracker` creates. When the other side goes away, the host drops the data peer that was still connecting, a joining phone goes on with the next tracker peer at once instead of after 10 s, and the same host found through another channel is probed again.

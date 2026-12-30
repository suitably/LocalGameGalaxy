en: **Melodiq:** a guest who poses as the host can no longer get hold of the admin's phone rights.
de: **Melodiq:** Wer sich als Host ausgibt, kommt nicht mehr an die Rechte des Admin-Handys.

- **Melodiq: a phone proves its device id without giving its secret away** (#2214): on the tracker the phone keeps one WebRTC certificate per party code and the host knows it again by the fingerprint of the connection, so somebody who answers as the host learns nothing they could use. The secret of #2190 goes only over the party room's own connection, or where a browser cannot keep a certificate. The host takes a device id from the data channel only and drops a later offer that names another certificate. What hosts stored for #2190 starts over: roles have to be given once more.

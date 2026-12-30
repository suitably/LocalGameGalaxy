en: **Melodiq:** a guest can no longer take over the admin's phone. Please give phones their roles again once.
de: **Melodiq:** Gäste können das Admin-Handy nicht mehr übernehmen. Bitte die Rollen einmal neu vergeben.

- **Melodiq: a phone proves its device id** (#2190): `identify` carries a random secret per party code. The host accepts a device id, its role and the replacement of its older connection only with the secret it first heard for that id; anyone else stays a guest under the peer id. Roles stored before this change are dropped when the phone connects again.

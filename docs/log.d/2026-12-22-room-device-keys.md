## 2026-12-22 — sealed room games prove the sending device (agent)

- `adr/0015-two-host-devices.md`: new decision 5, a device is known by its key (#1228): what is proven, what a lost key means for the user, what stays open.
- `open-questions.md`: Q46 and Q47 resolved. `tasks/HOST-STATE-MIRROR.md`: trust and limits updated.
- `tech/sync-protocol.md`: messages of sealed room games in their own item; `tech/tabletop-scripted-games.md`: trust model; `tech/persistence.md`: `party_device_keys_`, `galaxy_stammtisch_member_keys_`, `party_device_key_pair_`, `lgg_device_keys` kept for 2 years.
- Code outside `docs/` changed: `src/modules/room-game/sealed`, `src/modules/room-game/roomPeerRegistry.ts`, `src/modules/party`, `src/features/party`, the scripted card games' room hooks.
- `scripts/e2e/README.md`: scenario 7, a guest that lost its device key during Imposter.
- `adr/0015-two-host-devices.md` §5: slow ten-letter device code, a host with a new key keeps the room, what a member can still disturb (review of #1228).
- `open-questions.md`: Q48, what a member with a modified client can still do. `tech/persistence.md`: `SEALED_GAME` keeps the handled ids by player.

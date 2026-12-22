## 2026-12-22 — running games survive a host change (agent)

- `tasks/HOST-STATE-MIRROR.md`: new; design, sizes per game, decisions and limits for #1147. Row in `tasks/index.md`.
- `adr/0015-two-host-devices.md`: open point 1 decided; decision 2 corrected. `open-questions.md`: Q37 recorded as resolved. `tasks/TWO-HOSTS.md`: slice 4 and "Later" updated.
- `tech/sync-protocol.md`: message kind `mirror`, `setRoomRole`, `rivalRun`, presence `sealKey`, room state `standby`; `tech/persistence.md`: `party_standby_`, `lgg_device_keys`; `tech/architecture.md` and `tech/tabletop-scripted-games.md` name the mirror.
- Code outside `docs/` changed: `src/modules/room-game`, `src/modules/party`, `src/lib/catalog/partyTypes.ts`, hooks of GuessArt, Storyteller, Gartic Phone and the scripted card games.
- `scripts/e2e/README.md`: scenarios 4, 5 and 6 of the room listener test.
- After review: who can read a sealed game's secrets is stated in `HOST-STATE-MIRROR.md` and ADR-0015; the host chooses one standby device.

## 2026-12-21 — host handover logic (agent)

- `tech/sync-protocol.md`: `hostJoin` in presence, handover by `hostId` + `hostEpoch`, takeover prefers standby hosts.
- `adr/0015-two-host-devices.md` step 1 and `tasks/TWO-HOSTS.md` slices 1–2 corrected to what was built: no extra handover messages.
- Code outside `docs/` changed: `src/modules/party/logic/hostHandover.ts`, `hostJoin.ts`, `universalPartyManager.ts`, `partyRoster.ts`, `partySession.ts`.

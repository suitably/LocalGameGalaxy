## 2026-12-21 — host handover button and connection follow-up (agent)

- `tech/sync-protocol.md`: what devices do with their connections on a host change; standby announcement.
- `tasks/TWO-HOSTS.md`: slice A.3 marked done for the planned handover.
- Code outside `docs/` changed: `src/features/party/components/PartyHostHandover.tsx`, `PartyLobby.tsx`, `src/modules/party/logic/partyDirectHandover.ts` (grace period for the old host, no relink to the listener already in use, listener lookup retried), locales.

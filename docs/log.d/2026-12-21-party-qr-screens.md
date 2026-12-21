## 2026-12-21 — QR join screens for party rooms (agent)

- `tech/sync-protocol.md`: the lobby screen now starts the QR-signaled star (offer in the invite QR, answer code on the guest, host scan).
- `tasks/SERVERLESS-ROOMS.md`: open slice 4 (screens) marked done, with what was run.
- Code outside `docs/` changed: `src/features/party/components/` (`PartyShareCard`, `PartyDirectScan`, `PartyDirectLinkCard`), `src/modules/party/hooks/usePartyQrJoin.ts`, `partyQrLinks.ts`, `QRScannerDialog.tsx`, locales.

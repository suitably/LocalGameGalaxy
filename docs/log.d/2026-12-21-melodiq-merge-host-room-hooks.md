## 2026-12-21 — Melodiq: host room handler hooks merged (claude-code)

- `adr/0013-host-device-as-default-transport.md` and `melodiq-architecture.md` and `sync-protocol.md` name `hooks/useHostRoomServices.ts`, `components/HostRoomBridge.tsx` and the `logic/` files instead of the deleted hook and bridge files (#1156); PR 4b is done in `tasks/melodiq-simplify-tv-and-state.md`. Code changed: `useHostRemoteCommands.ts`, `useHostRoomServices.ts`, `HostRoomBridge.tsx`, `useDownloads.ts`, `connectedSingerIds.ts` and `startingParticipants.ts` (now in `logic/`).

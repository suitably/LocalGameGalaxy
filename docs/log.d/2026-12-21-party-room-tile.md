## 2026-12-21 — party room is a hub tile; hub description in game-catalog and ADR-0011 item 6 corrected (agent)

- `tech/game-catalog.md` §1: the hub no longer opens with a party-room entry; the party room is a place tile of the Party area.
- `adr/0011-one-game-catalogue.md` item 6: amended (maintainer decision).
- Code outside `docs/` changed: `src/features/party/definition.tsx` (`listing: 'hub'`), `src/features/hub/Hub.tsx`, `HubPartyRoom.tsx` removed, `src/lib/catalog/views.ts` (`routeOf` removed).

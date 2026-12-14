## 2026-12-14 — Typed phone-to-host API link for Melodiq (agent)

- `tech/sync-protocol.md` §4.2/§4.4: the phone's `api_request` bridge is `src/lib/companion/phoneHostLink.ts`, not DOM events; removed the wrong claim that host-internal events are DOM `CustomEvent`s. Code outside `docs/` changed (the module replaces three `window` event mechanisms).

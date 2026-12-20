## 2026-12-20 — proposed ADR-0013 host device as default transport (agent)

- New `adr/0013-host-device-as-default-transport.md` (status draft, maintainer has to accept) and its row in `adr/index.md`; open question Q30 added to `open-questions.md`. No code outside `docs/` changed.
- `docs/open-questions.md`: the Melodiq header question recorded as Q26 earlier today is renumbered Q29 (Q26–Q28 were already used); round 10 addendum (real-device run) added to `tasks/UX-AUDIT-2026-12.md`.
- `tasks/UX-AUDIT-2026-12.md`: root causes and fixes of the synced-play findings S1–S3 and P1.
- ADR-0013 revised: WebRTC star with the host as hub is the proposed default (no tunnel, guests stay browsers), encrypted rendezvous for signaling, fallback order, new alternatives and open points; Q30 text updated.

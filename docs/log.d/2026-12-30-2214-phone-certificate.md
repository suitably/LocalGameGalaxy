## 2026-12-30 — A phone proves itself to the Melodiq host with its certificate (agent)

- `tech/webrtc-signaling.md` §3 and §4, `tech/sync-protocol.md` §4.1, `tech/persistence.md` §1 and §2, `tech/dependencies.md` §2: over the tracker the phone's lasting DTLS certificate proves its device id instead of the secret, which a false host could collect (#2214). New database `lgg_party_certificates`, new dependency `@noble/hashes`. Code outside `docs/` changed (`lib/webrtc/partyCertificate.ts`, `lib/webrtc/logic/connectionCertificate.ts`, `lib/webrtc/logic/deviceSecrets.ts`).

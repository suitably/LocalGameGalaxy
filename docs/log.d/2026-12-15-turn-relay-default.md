## 2026-12-15 — TURN relay on by default (agent)

- `tech/webrtc-signaling.md` §6: Nexumia relay (`/api/turn`, `turnRelay.ts`, setting `galaxy_default_relay`); own TURN still wins.
- `tech/deployment.md` §2: `GET /api/turn`, secrets `TURN_KEY_ID` / `TURN_KEY_API_TOKEN`, 503 without them.
- `tech/privacy-notice.md` and `public/{privacy,datenschutz}.html`: relay through Cloudflare only when a direct connection fails, DTLS end-to-end, switch in settings.

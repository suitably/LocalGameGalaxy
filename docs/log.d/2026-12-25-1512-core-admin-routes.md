## 2026-12-25 — API keys, rights and feedback belong to the server core (agent)

- `tech/server-security.md` §3: `/api/auth/me`, `/api/config/apikeys*` and `/api/feedback` are registered by `server/src/core/adminRoutes.ts`, no longer by the Melodiq plugin (#1512).

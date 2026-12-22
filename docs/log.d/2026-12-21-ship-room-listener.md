## 2026-12-21 — room listener shipped in the server image and x64 archives (agent)

- `tech/deployment.md` §4: named build context `listener`, image contents and ports, release build and smoke tests.
- `tasks/ROOM-LISTENER.md` §4: the configuration is environment variables (`ROOM_LISTENER*`), not a `roomListener` config entry or `NEXUMIA_LISTENER_BIN`.
- `workflows/ci-cd-pipelines.md`: `docker-publish.yml` also runs on `listener/**`.
- Code outside `docs/` changed: `server/Dockerfile`, both compose files, `release.yml`, `docker-publish.yml`, `listener.yml`, `listener/notices.sh`, `scripts/pipeline/smoke-room-listener.sh`.

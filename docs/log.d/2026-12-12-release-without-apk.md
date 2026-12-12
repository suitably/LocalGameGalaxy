## 2026-12-12 — Release: published without APK when the keystore secret is missing (agent)

- `workflows/ci-cd-pipelines.md`, `tech/deployment.md`: a missing `ANDROID_KEYSTORE_BASE64` no longer fails a tag release; the release then has no `nexumia.apk` (maintainer decision 2026-12-12).

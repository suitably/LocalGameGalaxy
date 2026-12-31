## 2026-12-31 — TuneTrace: title, artist and year from a photo of the card, #2496 (Claude Code)

- New report [TuneTrace card reading](../reports/2026-12-31-tunetrace-card-ocr.md): three ways compared, Tesseract in the browser measured with synthetic photos, decision to build it. Real cards and a phone are open: [owner checks](../owner-checks.md).
- [architecture](../tech/architecture.md), [privacy-notice](../tech/privacy-notice.md), [deployment](../tech/deployment.md), [dependencies](../tech/dependencies.md), [ADR-0016](../adr/0016-one-web-origin.md), [external-sources](../references/external-sources.md): Tesseract is served from our host, cached on first use and not precached; both public privacy notices say that the photo stays on the device. Code outside `docs/` changed.

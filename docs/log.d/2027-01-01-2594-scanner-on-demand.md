## 2027-01-01 — QR scanner library loaded on demand, #2594 (Claude Code)

- [architecture](../tech/architecture.md) §3.2: reuse row for `QRScannerDialog` and the rule about `qrCamera.ts`; [pipeline-quality-gates](../tech/pipeline-quality-gates.md): smoke step `scannerOnDemand.mjs`. Code outside `docs/` changed.
- Decision: the library is loaded inside the dialog instead of wrapping the dialog in `React.lazy`. The dialog is 3 KB, so its seven users stay as they are, it opens with the tap, and a failed load is said in it with "Try again"; `React.lazy` would keep the failure until a reload.

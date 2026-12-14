## 2026-12-14 — CodeQL fixes: shared helpers and rules named (agent)

- `tech/architecture.md` §2 and §3.2: `src/lib/secureRandom.ts` (random ids, codes, tokens from Web Crypto, no `Math.random` fallback) and `src/lib/url/safeUrl.ts` (`normalizeServerUrl`, `safeMediaSrc`) added to the reuse catalog (#1013, #1016).
- `tech/coding-conventions.md` §2: three review rules added — no `Math.random` for ids/tokens/codes, no unchecked outside URL stored or put into a `src`, no outside values in a `console.*` format string (#1013, #1014, #1016).
- `tech/sync-protocol.md`: `helper_config` — the phone stores the URL only when it is http(s); site Web Push — a failed signing answers 502 without the cause (#1013, #1019).
- `tech/song-pipeline.md`: USDB HTML is turned into text by `services/htmlText.ts` (#1017).

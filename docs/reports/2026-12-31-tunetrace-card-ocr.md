---
type: Report
title: 'TuneTrace: reading title, artist and year from a photo of a card'
description: 'Comparison of three ways to read a song card on the own devices, and measurements of Tesseract in the browser with 120 synthetic photos of invented cards; decision to build it, and what no test covers (real cards, a phone).'
tags: [tunetrace, ocr, tesseract, webassembly, measurement]
status: stable
generated:
  at: 2026-12-31T18:00:00Z
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-31T18:00:00Z
  method: 'Ran src/games/tunetrace/cardPhoto.ts, bundled by Vite, in headless Chromium on a Linux x64 container (4 cores) over synthetic photos; file sizes measured on the built files. No real card, no real camera, no phone.'
sources:
  - 'src/games/tunetrace/cardPhoto.ts'
  - 'src/games/tunetrace/logic/cardText.ts'
  - 'src/games/tunetrace/logic/evenLight.ts'
  - 'https://github.com/suitably/LocalGameGalaxy/issues/2496'
  - 'https://github.com/naptha/tesseract.js'
  - 'https://developers.google.com/ml-kit/vision/text-recognition/android'
---

# TuneTrace: reading a card from a photo

Investigation for [#2496](https://github.com/suitably/LocalGameGalaxy/issues/2496). **Decision: build it with Tesseract in the browser.** On synthetic photos 85 % of the cards need no typing or a fix of at most two characters per field, in 1.3 s on a desktop computer. **Not measured: real cards, a real camera and a phone**; the environment has none of them ([owner checks](../owner-checks.md#2496--tunetrace-reading-a-real-card)).

## 1. Ways to read the text

| Way                                                   | Works for                         | Download                                     | Licence                                  | Verdict                                                                                                                  |
| ----------------------------------------------------- | --------------------------------- | -------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Tesseract as WebAssembly (`tesseract.js` 7.0.0)       | every browser and the Android app | 6.5 MB once (table below), from our own site | Apache-2.0                               | **chosen**: one implementation for everybody, works offline afterwards                                                   |
| Android text recognition (Google ML Kit)              | the Android app only              | about 4 MB in the APK, or Play services      | proprietary terms, not on our allow-list | rejected: closed code in an AGPL app that has no Google services, and browsers would still need the other way            |
| Companion server (native Tesseract or a larger model) | people who run a server           | none on the phone                            | depends on the model                     | rejected: most users have no server, and the same engine gives the same text; worth another look only for a larger model |

Only the first one was run. The ML Kit size is Google's figure as a web search returned it, not measured.

## 2. How it reads

1. The photo is scaled to 1200 pixels, turned grey, and every pixel compared with the mean around it (`evenLight`). With a single reading, 50 to 53 % of 30 to 40 cards of the first set needed at most a small fix without this step, and 68 % with it: gradients and shadows hide the text.
2. A first reading finds the text anywhere on the photo and how far it is turned (`findTextArea`).
3. That part is straightened, enlarged to 900 pixels and read again. That raised the 68 % to 80 to 85 %.
4. If title, artist or year is missing, both readings are repeated with another way of parting text from its ground (Sauvola first, then Otsu).
5. `readCardText` puts the words into rows. The largest possible year is the year; text above it is the artist and below it the title, otherwise the widest gap parts title and artist.

## 3. Measurements

Photos: invented songs and artists (German, French, Spanish and Swedish ones among them) in 8 typefaces on 9 grounds, most of them gradients, in three arrangements. Turned by up to 6°, tilted by up to 14°, the card 43 to 74 % as wide as the photo, with shadow, blur, noise and JPEG artefacts. The settings were chosen on two other sets; the last set below was drawn after that and read once.

| 120 photos, last set                                  | Result                          |
| ----------------------------------------------------- | ------------------------------- |
| year right                                            | 97 %                            |
| title right, artist right                             | 78 %, 76 %                      |
| all three right                                       | 62 %                            |
| all three right, or at most two wrong characters each | **85 %**                        |
| title and artist not swapped                          | 98 %                            |
| nothing usable                                        | 2 %                             |
| cards with accents: all right / with a small fix      | 33 % / 81 %                     |
| time per card, four at once on 4 cores                | median 1.3 s, 90 % within 2.5 s |

The set before it, read with nearly the same code, gave 43 % and 81 %, so expect a spread of this size. One card at a time took a median of 1.2 s (20 cards). Times include starting the library from the browser's cache, not the first download. A mid-range phone is slower; by how much is **unverified**.

| File                                    | Size                                    |
| --------------------------------------- | --------------------------------------- |
| `tesseract-core-simd-lstm.wasm.js`      | 3.9 MB, 1.5 MB compressed               |
| language data English / German / French | 3.0 / 1.3 / 0.7 MB (already compressed) |
| library and worker                      | under 0.2 MB                            |

English alone was worse (80 % instead of 85 to 88 % on 40 cards of the first set). Typical mistakes: `ß` read as `B`, a lost accent, thin type on a strong gradient.

The synthetic photos have no glare, no fingers, no worn print and no lens blur towards the edge. Real photos may be worse, which is why the text is only a proposal in the form.

## 4. Traps in tesseract.js 7.0.0

- Languages passed as `{ code, data }` never start: the worker joins their data instead of their codes. So the files have to be served under their own names.
- When language data cannot be loaded, `createWorker` neither resolves nor rejects; only `errorHandler` is called.
- Without `workerPath`, `corePath` and `langPath` it loads everything from a public CDN.
- The language files keep their compressed content but lose the ending `.gz`: the Android build unpacks and renames assets that end with it ([report](https://stackoverflow.com/questions/4666098/why-does-android-aapt-remove-gz-file-extension-of-assets)). The library sees by the content that they are compressed.

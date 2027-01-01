## 2026-12-31 — TuneTrace: all changes of a deck as one pull request, #2519 (Claude Code)

- [architecture](../tech/architecture.md): the deck editor submits corrections, added cards and removals together (`logic/changes.ts`, `logic/changeCsv.ts`, `components/DeckSubmission.tsx`). Corrections from a round and added cards from the start screen use the same `logic/collectionPr.ts` now, so there is one branch in the fork, `tunetrace-changes`; an open pull request from `tunetrace-additions` or `tunetrace-corrections` is continued (`formerBranches` in `src/lib/githubForkPr.ts`).
- [persistence](../tech/persistence.md), [data-models](../tech/data-models.md): `corrections` and `removed` of `TuneTraceDB` get the optional field `sent`, as `added` has it. No new database version: it is not an index, and records without it count as not submitted.
- A change is marked as sent only when the resulting file has it. Undoing a change that was sent does not take it out of the open pull request.

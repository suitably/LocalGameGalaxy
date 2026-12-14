## 2026-12-14 — Melodiq: audio controller split into hooks (agent)

- `tech/melodiq-architecture.md`: `useSessionAudioController.ts` names the hooks it composes (`useAudioPositionTracking`, `useAudioResumeOnSourceChange`, `useSessionKeyboardShortcuts`, `useAutostartPlayback`, `useSessionVolumeSync`); the hotkeys and the mode-switch resume now live in those files.

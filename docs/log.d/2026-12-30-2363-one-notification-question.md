## 2026-12-30 — One question in the notification settings (Claude Code)

- `tech/architecture.md` §3.3: `NotificationSettings` asks once, `useNotificationChannel` is the one place that reads and changes the channel, the servers are collapsed (#2363). Code outside `docs/` changed (`src/components/push/`, `src/lib/push/notificationChannels.ts`).

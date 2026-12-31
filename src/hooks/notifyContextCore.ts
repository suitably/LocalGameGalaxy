/**
 * The app's one toast API [ID: HOOK-NOTIFY]. `useNotify()` returns `notify(message, severity)`;
 * `NotificationProvider` (app shell) shows the toasts. Lives in `hooks/` so every layer may call it.
 * Without a provider (isolated tests) `notify` does nothing.
 */
import { createContext, useContext } from 'react';
import type { NoticeAction, NoticeSeverity } from '../lib/notifyQueue';

/**
 * Stable across renders. An empty message is ignored; the default severity is `info`. `action` adds
 * one button; it is only for what the user can also do elsewhere, the toast goes away by itself.
 * `untilClosed` keeps the toast until the user closes it; only for what must not be missed. Other
 * toasts are shown before it. `signal` takes the toast away when what it says no longer fits the
 * page; `onClosed` runs when the user closes it or its time is over, not after `signal`.
 */
export type Notify = (
  message: string | null | undefined,
  severity?: NoticeSeverity,
  action?: NoticeAction,
  options?: { untilClosed?: boolean; signal?: AbortSignal; onClosed?: () => void },
) => void;

export const NotifyContext = createContext<Notify>(() => {});

export const useNotify = (): Notify => useContext(NotifyContext);

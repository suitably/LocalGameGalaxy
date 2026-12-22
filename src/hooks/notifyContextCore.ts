/**
 * The app's one toast API [ID: HOOK-NOTIFY]. `useNotify()` returns `notify(message, severity)`;
 * `NotificationProvider` (app shell) shows the toasts. Lives in `hooks/` so every layer may call it.
 * Without a provider (isolated tests) `notify` does nothing.
 */
import { createContext, useContext } from 'react';
import type { NoticeSeverity } from '../lib/notifyQueue';

/** Stable across renders. An empty message is ignored; the default severity is `info`. */
export type Notify = (message: string | null | undefined, severity?: NoticeSeverity) => void;

export const NotifyContext = createContext<Notify>(() => {});

export const useNotify = (): Notify => useContext(NotifyContext);

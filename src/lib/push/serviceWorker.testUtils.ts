import { vi } from 'vitest';
import source from '../../../public/sw-push.js?raw';

interface ShownNotification {
  title: string;
  options: { body: string; icon: string; data: { url: string } };
}

/** Runs `public/sw-push.js` like the browser does, on `origin` with the given browser language. */
export function loadPushWorker({ origin = 'https://app.example', language = 'en' } = {}) {
  const handlers = new Map<string, (event: unknown) => void>();
  const shown: ShownNotification[] = [];
  const openWindow = vi.fn(async (url: string) => void url);
  const windows: { focus: () => void; navigate: (url: string) => void }[] = [];
  const worker = {
    addEventListener: (name: string, handler: (event: unknown) => void) =>
      handlers.set(name, handler),
    location: { origin },
    navigator: { language },
    registration: {
      showNotification: (title: string, options: ShownNotification['options']) =>
        shown.push({ title, options }),
    },
  };
  new Function('self', 'clients', source)(worker, { matchAll: async () => windows, openWindow });

  return {
    openWindow,
    /** Open tabs of the app. */
    windows,
    /** A push arrives; returns the notification it shows. */
    push(text?: string): ShownNotification {
      const data = text === undefined ? null : { json: () => JSON.parse(text), text: () => text };
      handlers.get('push')!({ data, waitUntil: () => undefined });
      return shown.at(-1)!;
    },
    /** The user taps a notification with this data. */
    async click(data: unknown): Promise<void> {
      let done: unknown;
      handlers.get('notificationclick')!({
        notification: { close: () => undefined, data },
        waitUntil: (work: unknown) => (done = work),
      });
      await done;
    },
  };
}

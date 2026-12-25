/**
 * sw-push.js - Background Web Push Service Worker Event Listeners
 * Handles incoming OS push events and notification clicks even when browser tabs are closed.
 */

self.addEventListener('push', function (event) {
  // For a push without a readable text: any game, in the language of the browser (#1462).
  const german = /^de/i.test(self.navigator.language || '');
  const fallback = { title: 'Nexumia', body: german ? 'Du bist dran!' : "It's your turn!" };
  let payload = {
    title: fallback.title,
    body: fallback.body,
    url: '/',
    icon: '/pwa/icon_full.png',
    tag: 'lgg-game-turn',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = Object.assign(payload, parsed);
      payload.url = ownUrl(payload.url, '/');
      payload.icon = ownUrl(payload.icon, undefined);
    }
  } catch (e) {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  const title = payload.title || fallback.title;
  const options = {
    body: payload.body || fallback.body,
    icon: payload.icon || '/pwa/icon_full.png',
    badge: '/pwa/icon_full.png',
    tag: payload.tag || 'lgg-game-turn',
    renotify: true,
    data: {
      url: payload.url || '/',
      timestamp: Date.now(),
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const data = event.notification.data;
  const targetUrl = data && data.url ? ownUrl(data.url, '/') : '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if ('focus' in client) {
          if (targetUrl && targetUrl !== '/') {
            client.navigate(targetUrl);
          }
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    }),
  );
});

/** `url` if it leads to this app, else `fallback`: whoever sends a push chooses its links (#1741). */
function ownUrl(url, fallback) {
  try {
    return new URL(url, self.location.origin).origin === self.location.origin ? url : fallback;
  } catch (e) {
    return fallback;
  }
}

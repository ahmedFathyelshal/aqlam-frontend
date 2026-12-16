// Receives browser push messages and shows them as system notifications; clicking one opens the app at its link.
self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || 'أقلام';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
      // The person is already looking at the app: its bell and chat show the news, so don't interrupt.
      if (windows.some(w => w.visibilityState === 'visible' && w.focused)) return undefined;
      return self.registration.showNotification(title, {
        body: data.body || '',
        icon: '/favicon.png',
        badge: '/favicon.png',
        dir: 'auto',
        data: { link: data.link || '/' },
      });
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/';
  const target = new URL(link, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
      for (const w of windows) {
        if ('focus' in w) {
          w.navigate(target);
          return w.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

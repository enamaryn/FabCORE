// MVP-08.4 · service worker FabCore (portée /app/) : affiche les notifications push et ouvre l'écran visé.
// Aucun cache hors ligne : l'interface reste servie par le serveur de l'atelier.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const url = typeof data.url === 'string' && data.url.startsWith('/app') ? data.url : '/app#alerts';
  event.waitUntil(self.registration.showNotification(typeof data.title === 'string' ? data.title : 'FabCore', {
    body: typeof data.body === 'string' ? data.body : '',
    tag: typeof data.tag === 'string' ? data.tag : undefined,
    icon: '/app/icons/pwa-192.png',
    badge: '/app/icons/pwa-192.png',
    data: { url },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '/app#alerts', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => client.url.startsWith(self.location.origin + '/app'));
    if (open) { await open.focus(); return open.navigate(url); }
    return self.clients.openWindow(url);
  })());
});

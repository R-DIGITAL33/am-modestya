// Notification de vente pour l'appli admin.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  let sale = { title: 'Nouvelle vente !', body: 'Une commande vient d’être payée.' };
  try {
    sale = event.data.json();
  } catch {
    // appareil enregistré avant le détail des ventes : réappuyer sur « Activer les notifications »
  }
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(sale.title, { body: sale.body, icon: '/icon-192.png', vibrate: [200, 100, 200] }),
      self.clients.matchAll({ type: 'window' }).then((pages) => pages.forEach((page) => page.postMessage('sale'))),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/admin'));
});

// Notification de vente pour l'appli admin.
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Nouvelle vente !', {
      body: 'Une commande vient d’être payée sur AM Modestya.',
      icon: '/icon-192.png',
      vibrate: [200, 100, 200],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/admin'));
});

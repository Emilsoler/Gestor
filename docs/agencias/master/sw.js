// Service worker del panel máster: solo muestra los avisos de los chats y de las solicitudes (no guarda copias de la app ni de datos).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
// La función manda direcciones viejas (las de Cobranzas): '…#agencias' son las solicitudes y '…#agencias-chats', los chats.
const destino = (u) => (/#agencias$/.test(String(u || '')) ? 'solicitudes' : 'chats');
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { c: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(String(d.t || 'Mutual Bell'), { body: String(d.c || ''), icon: '../icons/apple-touch-icon.png', data: { abrir: destino(d.u) } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const abrir = e.notification.data?.abrir === 'solicitudes' ? 'solicitudes' : 'chats';
  e.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const mia = abiertas.find((c) => new URL(c.url).pathname.startsWith(new URL(self.registration.scope).pathname));
    if (mia) { mia.postMessage({ abrir }); await mia.focus(); return; }
    await self.clients.openWindow(new URL(`./#ver-${abrir}`, self.registration.scope).href);
  })());
});

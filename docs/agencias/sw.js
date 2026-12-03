// Service worker del cotizador: solo muestra los avisos de las solicitudes (aprobada, rechazada o en revisión).
// No guarda copias de la app ni de datos: sin «fetch», todo sigue yendo a la red como antes.
// El panel máster tiene el suyo (master/sw.js); por estar en una carpeta más adentro, ese manda allá.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const mias = async () => {
  const raiz = new URL(self.registration.scope).pathname;
  return (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
    .filter((c) => { const p = new URL(c.url).pathname; return p.startsWith(raiz) && !p.startsWith(raiz + 'master/') && !p.startsWith(raiz + 'cliente/'); });
};

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { c: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    await self.registration.showNotification(String(d.t || 'Mutual Bell'), { body: String(d.c || ''), icon: 'icons/apple-touch-icon.png' });
    // Si el cotizador está abierto, que actualice «Mis solicitudes» sin esperar al minuto.
    for (const c of await mias()) c.postMessage({ novedad: true });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [abierta] = await mias();
    if (abierta) { abierta.postMessage({ abrir: 'solicitudes' }); await abierta.focus(); return; }
    await self.clients.openWindow(new URL('./#solicitudes', self.registration.scope).href);
  })());
});

// Service worker: hace que la app abra sin conexión y que siempre use la última versión.
//
// - Archivos de la app (HTML, CSS, JS): primero la red, para que una actualización se vea
//   en la siguiente apertura; si no hay red o tarda, se usa la copia guardada.
// - Tipografías e íconos: primero la copia guardada (no cambian).
// - Todo lo que no es de este sitio (la base de datos) va directo a la red: acá no se guardan datos.
//
// Al cambiar la lista de archivos o una tipografía/ícono, subir VERSION para renovar la copia.
const VERSION = 'gestor-v36';
const ESPERA_MS = 4000;

const NUCLEO = [
  './', 'styles.css', 'app.js', 'datos.js', 'liquidacion.js', 'cuenta.js', 'excel.js', 'oficio.js', 'seguimiento.js', 'jueces.js', 'jueces-de-paz.json', 'convenio.js', 'modelos/convenio-prendario.docx', 'config.js', 'manifest.webmanifest', 'vendor/supabase.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/plex-sans-latin-300.woff2', 'fonts/plex-sans-latin-400.woff2', 'fonts/plex-sans-latin-500.woff2', 'fonts/plex-sans-latin-600.woff2',
  'fonts/plex-mono-latin-400.woff2', 'fonts/plex-mono-latin-500.woff2',
  'fonts/cinzel-latin-400-normal.woff2', 'fonts/eb-garamond-latin-400-italic.woff2', 'fonts/poppins-latin-600-normal.woff2', 'fonts/poppins-latin-700-normal.woff2',
  'img/causas.jpg', 'img/agenda.jpg', 'img/acuerdos.jpg', 'img/plantillas.jpg', 'img/liquidaciones.jpg', 'img/cobros.jpg', 'img/jurisprudencia.jpg', 'img/sac.jpg', 'img/justicia.jpg', 'img/jueces.jpg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(NUCLEO)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // Solo las copias propias: las de cobranzas y prenda son de sus service workers (mismo sitio, copias compartidas).
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('gestor-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const pedido = e.request, url = new URL(pedido.url);
  if (pedido.method !== 'GET' || url.origin !== self.location.origin) return;
  // Las otras apps (cobranzas/, prenda/ y marketplace/) tienen su propio service worker: lo suyo no se toca acá.
  if (url.pathname.includes('/cobranzas/') || url.pathname.includes('/prenda/') || url.pathname.includes('/marketplace/')) return;
  const fijo = /\/(fonts|icons|img)\//.test(url.pathname);
  e.respondWith(fijo ? copiaPrimero(pedido) : redPrimero(e, pedido));
});

async function guardar(pedido, respuesta) {
  if (respuesta && respuesta.ok && respuesta.type === 'basic') {
    const c = await caches.open(VERSION);
    await c.put(pedido, respuesta.clone());
  }
  return respuesta;
}

async function copiaPrimero(pedido) {
  return (await caches.match(pedido)) || guardar(pedido, await fetch(pedido));
}

async function redPrimero(e, pedido) {
  const deRed = fetch(pedido, { cache: 'no-cache' }).then((r) => guardar(pedido, r));
  e.waitUntil(deRed.catch(() => {})); // si la red llega tarde, igual renueva la copia
  const espera = new Promise((ok) => setTimeout(ok, ESPERA_MS, null));
  try {
    const r = await Promise.race([deRed, espera]);
    if (r) return r;
  } catch { /* sin red: se usa la copia */ }
  const copia = (await caches.match(pedido, { ignoreSearch: true })) || (pedido.mode === 'navigate' ? await caches.match('./') : null);
  return copia || deRed;
}

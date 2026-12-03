// Avisos al celular de la agencia (pedido de la persona del 03/12/2026): cuando la Mutual pasa una solicitud a revisión,
// la aprueba o la rechaza, al vendedor que la mandó le llega una notificación. El aviso lo manda la función `agencias`
// (avisar_estado, que pide el panel máster); acá solo se registra este celular y se muestra el estado de los avisos.
//
// En el iPhone los avisos web andan solo con iOS 16.4 o más y el cotizador agregado a la pantalla de inicio, abierto
// desde ahí: si no, la tarjeta explica cómo agregarlo. Al salir de la cuenta, el celular se da de baja, para que no le
// lleguen a otra persona que use el mismo teléfono los avisos de esta cuenta.

const deB64u = (x) => Uint8Array.from(atob(String(x).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (String(x).length % 4)) % 4)), (c) => c.charCodeAt(0));
const sePuede = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** El service worker puede no quedar listo nunca (si no se pudo registrar): se espera un rato y se sigue. */
const swListo = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('sin service worker')), 8000))]);

// estado: revisando | no (este navegador no puede) | ios (iPhone sin agregar a la pantalla de inicio) | denegado | inactivo | activo | error
export const A = { estado: 'revisando', msg: '', ocupado: false };
let llamar = null, repintar = () => {};

/** Una sola vez, al abrir el cotizador (no en el panel): registra el service worker y atiende lo que avisa. */
export function prepararAvisos({ alMensaje }) {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('sw.js').catch(() => { /* el cotizador funciona igual sin él */ });
  navigator.serviceWorker.addEventListener('message', (e) => alMensaje?.(e.data || {}));
}

/** Con la agencia adentro: con qué pedirle a la función y cómo redibujar la tarjeta. */
export async function iniciarAvisos(fn, render) {
  llamar = fn; repintar = render;
  await revisarAvisos();
  // Un celular con los avisos activados queda a nombre de la cuenta que entró: si antes lo usaba otra, deja de recibir los suyos.
  if (A.estado === 'activo') {
    try { const sub = await (await swListo()).pushManager.getSubscription(); if (sub) await llamar({ accion: 'aviso_suscribir', suscripcion: sub.toJSON(), agente: navigator.userAgent }); } catch { /* se reintenta al volver a entrar */ }
  }
}

const poner = (estado, msg = A.msg) => { const cambio = A.estado !== estado || A.msg !== msg; A.estado = estado; A.msg = msg; if (cambio) repintar(); };

export async function revisarAvisos() {
  if (!sePuede()) { poner(esIOS() && !instalada() ? 'ios' : 'no'); return; }
  try {
    if (Notification.permission === 'denied') { poner('denegado'); return; }
    poner((await (await swListo()).pushManager.getSubscription()) ? 'activo' : 'inactivo');
  } catch { poner('error'); }
}

async function activar() {
  try {
    if ((await Notification.requestPermission()) !== 'granted') { A.msg = 'No diste el permiso: los avisos quedaron apagados.'; await revisarAvisos(); repintar(); return; }
    const reg = await swListo();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64u((await llamar({ accion: 'aviso_clave' })).publica) });
    await llamar({ accion: 'aviso_suscribir', suscripcion: sub.toJSON(), agente: navigator.userAgent });
    A.estado = 'activo'; A.msg = 'Listo. Si querés, probalo con «Mandarme un aviso de prueba».';
  } catch (e) { A.msg = e?.message ? `No se pudieron activar los avisos: ${e.message}` : 'No se pudieron activar los avisos.'; await revisarAvisos(); }
}

async function probar() {
  try {
    const r = await llamar({ accion: 'aviso_probar' });
    A.msg = r.enviados ? 'Aviso enviado: tendría que llegarte en unos segundos.' : r.celulares ? 'No se pudo entregar el aviso. Desactivá y volvé a activar los avisos.' : 'Este celular no quedó registrado. Desactivá y volvé a activar los avisos.';
  } catch (e) { A.msg = e?.message || 'No se pudo mandar el aviso de prueba.'; }
}

async function desactivar() {
  try {
    const sub = await (await swListo()).pushManager.getSubscription();
    if (sub) { await llamar({ accion: 'aviso_quitar', suscripcion: { endpoint: sub.endpoint } }).catch(() => {}); await sub.unsubscribe(); }
    A.estado = 'inactivo'; A.msg = 'Avisos desactivados en este celular.';
  } catch (e) { A.msg = e?.message || 'No se pudieron desactivar.'; }
}

/** Al salir de la cuenta: este celular deja de recibir los avisos de esa cuenta. Nunca frena la salida. */
export async function soltarAvisos() {
  try {
    if (!sePuede() || !llamar) return;
    const sub = await (await swListo()).pushManager.getSubscription();
    if (!sub) return;
    await Promise.race([llamar({ accion: 'aviso_quitar', suscripcion: { endpoint: sub.endpoint } }), new Promise((ok) => setTimeout(ok, 4000))]).catch(() => {});
    await sub.unsubscribe();
  } catch { /* igual se sale */ } finally { A.estado = 'revisando'; A.msg = ''; llamar = null; }
}

/** La tarjeta de «Mis solicitudes». `corta`: debajo de «Solicitud enviada», solo si todavía no están activados. */
export function htmlAvisos(corta = false) {
  const e = A.estado;
  if (corta && !['inactivo', 'ios'].includes(e)) return '';
  const msg = A.msg ? `<p class="hint m0" role="status">${esc(A.msg)}</p>` : '';
  const dis = A.ocupado ? ' disabled' : '';
  let cuerpo = '';
  if (e === 'revisando' || e === 'no') {
    if (e === 'no' && !corta) cuerpo = '<p class="hint m0">Este navegador no puede recibir avisos. Vas a ver las novedades acá, en «Mis solicitudes».</p>';
    else return '';
  } else if (e === 'ios') {
    cuerpo = '<p class="m0">Para que te avisemos en el iPhone cuando la Mutual responda tus solicitudes, agregá el cotizador a la pantalla de inicio: en Safari tocá <b>Compartir</b> → <b>Agregar a pantalla de inicio</b>. Después abrilo desde ese ícono y tocá «Activar avisos» acá.</p>';
  } else if (e === 'denegado') {
    cuerpo = '<p class="m0">Los avisos están bloqueados en este celular. Para recibirlos, permití las notificaciones del cotizador en los ajustes del celular y volvé a esta pantalla.</p>';
  } else if (e === 'activo') {
    cuerpo = `<p class="m0">Avisos activados: te avisamos en este celular cuando la Mutual pase una solicitud a revisión, la apruebe o la rechace.</p>
      <div class="acciones"><button class="btn chico" type="button" data-aviso="probar"${dis}>Mandarme un aviso de prueba</button><button class="btn chico" type="button" data-aviso="quitar"${dis}>Desactivar avisos</button></div>`;
  } else {
    cuerpo = `<p class="m0">¿Querés que te avisemos en el celular cuando la Mutual pase una solicitud a revisión, la apruebe o la rechace?</p>
      <div class="acciones"><button class="btn primario chico" type="button" data-aviso="activar"${dis}>Activar avisos</button></div>`;
  }
  return `<div class="avisos-cel no-imprimir">${cuerpo}${msg}</div>`;
}

/** Los botones de la tarjeta. Devuelve true si el clic era de acá. */
export function clicAvisos(t) {
  const que = t.dataset.aviso;
  if (!que) return false;
  if (A.ocupado || !llamar) return true;
  A.ocupado = true; A.msg = ''; repintar();
  (que === 'activar' ? activar() : que === 'probar' ? probar() : desactivar()).finally(() => { A.ocupado = false; repintar(); });
  return true;
}

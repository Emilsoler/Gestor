// Panel máster del cotizador: lo que la Mutual administra (solicitudes y su aprobación, Formulario 03 y contratos de prenda,
// agencias, chats, parámetros, cotizaciones y estadísticas). Vive en el cotizador porque es parte del otorgamiento de créditos
// (pedido de la persona del 27/11/2026). Entra solo un miembro de la Mutual: lo controla la base, no esta pantalla.
// La base (../../cobranzas/datos.js, con su sesión) y los estilos se comparten con Créditos y Cobros.
import {
  D, modoPanel, iniciar, reconectar, entrar, salir, cambiarClave, alCambiar, mensaje,
  leerAgencias, leerConectadas, contarSolicitudes, leerTablero, guardarAjustesAgencias, altaAgencia, crearAgencia, crearVendedor, activarVendedor, activarAgencia, resolverSolicitud, documentosSolicitud, leerDocumentos, verificarDocumentos, leerDocumentosSueltos, consultarBCRA, aprobarMostrador, subirDocMostrador, eliminarSolicitud, eliminarCotizaciones, estadisticasAgencias,
  logosAgencias, guardarLogoAgencia, quitarLogoAgencia,
  consultarInfoAuto, consultarInfoAutoTodo, entidadesCheques,
  chatsAgencias, chatResumen, verChat, responderChat, cerrarChat, eliminarChat, iniciarChat, claveAvisos, registrarAvisos, quitarAvisos, probarAvisos,
} from '../../cobranzas/datos.js';
import { GRUPOS_MUTUAL, MOSTRADOR, solicitudAbierta, htmlAgencias, htmlPestanas, htmlConectadas, htmlFaltanGen, circulo, parametrosEnTexto, leerParametros, destinatariosChat, TABS_AGENCIAS } from './panel.js?v=20261223a';
import { abrirImagen, modoSugerido, armarLogo } from './logo.js?v=20261218a';
import { htmlDirecta, nuevaDirecta, controlDirecta, prepararArchivo, MAX_POR_GRUPO } from './directa.js?v=20261218a';
import { htmlVehiculos, nuevoVehiculos, controlVehiculos, hojaVehiculo } from './vehiculos.js?v=20261218a';
import { htmlRapida, nuevaRapida, calcularRapida, textoRapida, hojaRapida } from './mostrador.js?v=20261218a';
import { imprimir } from '../hoja.js?v=20261218a';
import { datosDeSolicitud, textoVencimientos, armarFormularios, hojaDePrueba, conDomicilioDelDeudor, aplicarLectura } from './prendaforms.js?v=20261218a';
import { armarAsentimiento } from './asentimiento.js?v=20261218a';
import { armarRecibo, bancoDelCbu, codigoBancoCbu } from './recibo.js?v=20261218a';
import { agregarHojas, agregarConstancia, cargarConstancia, VIGENCIA_CONSTANCIA } from './anexos.js?v=20261218a';
import { agregarHojaInterna, liquidacionDe } from './interna.js?v=20261218a';
import { calcularTablero } from './tablero.js?v=20261218a';
import { esc, hoy, cuantos } from '../../cobranzas/textos.js';
// Aparte, para que un navegador con la copia anterior de datos.js (no lleva versión) abra igual el panel, sin la bandeja.
import * as BASE from '../../cobranzas/datos.js';
const leerBandeja = async () => (BASE.leerBandeja ? BASE.leerBandeja() : null);
const marcarSolicitudLeida = (...xs) => BASE.marcarSolicitudLeida(...xs);
const pedirDocumentos = (...xs) => BASE.pedirDocumentos(...xs);

const CLAVE_MIN = 10;
const agVacio = () => ({
  rap: nuevaRapida(),
  veh: nuevoVehiculos(),
  dir: nuevaDirecta(),
  est: { dias: 30, filas: null, error: '' },
  datos: null, cargando: false, error: '', tab: 'nuevo', msg: '', docs: new Map(), verif: new Map(), notas: {}, pedidos: {}, p: {}, alta: {}, vend: {}, logos: null, logosPidiendo: false, logo: null, logoBorrar: '', pend: 0, bandeja: null, carpeta: 'entrada', abierta: '', conx: { filas: null }, agElegida: '', borrar: '', borrarCot: '', selCot: new Set(), gen: null, nueva: null,
  chat: { lista: [], atencion: 0, espera: 0, error: '', hilo: null, mensajes: [], texto: '', enviando: false, push: 'cargando', pushMsg: '' },
});
modoPanel();
const S = { pantalla: 'arranque', vista: 'agencias', falla: '', ag: agVacio() };
const esSolapa = (t) => TABS_AGENCIAS.some(([k]) => k === t);
try { const t = localStorage.getItem('cb.agTab'); if (esSolapa(t)) S.ag.tab = t; } catch { /* sin almacenamiento */ }

const $ = (s) => document.querySelector(s);
const movil = window.matchMedia('(max-width: 720px)');
const vacio = (titulo, texto) => `<div class="empty"><b>${esc(titulo)}</b>${esc(texto)}</div>`;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, Math.min(12000, Math.max(3200, msg.length * 55)));
}
/** Lo que se escribe en los formularios vive en S (data-k="ag.alta.nombre"), así sobrevive a los redibujos. */
function poner(ruta, v) {
  const ks = ruta.split('.'); let o = S;
  for (const k of ks.slice(0, -1)) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
  o[ks[ks.length - 1]] = v;
}
function guardarFoco(caja) {
  const a = document.activeElement;
  if (!a || !caja.contains(a) || !(a.dataset?.k || a.id)) return null;
  let sel = null; try { if (a.selectionStart != null) sel = [a.selectionStart, a.selectionEnd]; } catch { /* sin selección */ }
  return { k: a.dataset.k, id: a.id, sel };
}
function devolverFoco(f) {
  if (!f) return;
  const el = f.k ? document.querySelector(`[data-k="${CSS.escape(f.k)}"]`) : document.getElementById(f.id);
  if (!el || el === document.activeElement) return;
  el.focus({ preventScroll: true });
  if (f.sel) try { el.setSelectionRange(f.sel[0], f.sel[1]); } catch { /* tipos sin selección */ }
}
function copiar(texto) {
  navigator.clipboard.writeText(texto).then(() => toast('Copiado'), () => toast('No se pudo copiar en este dispositivo'));
}
// `otros` ([{blob, archivo}]) salen junto con el primero: en el celular se comparten todos de una vez, porque el
// teléfono no deja abrir «compartir» dos veces con un solo toque.
async function entregar(blob, archivo, otros = []) {
  const todos = [{ blob, archivo }, ...otros];
  const fs = typeof File === 'function' ? todos.map((x) => new File([x.blob], x.archivo, { type: x.blob.type })) : null;
  if (movil.matches && fs && navigator.canShare?.({ files: fs })) {
    try { await navigator.share({ files: fs, title: archivo }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  for (const x of todos) {
    const url = URL.createObjectURL(x.blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: x.archivo });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return true;
}
const verVista = () => render();
const recordar = (tab) => { try { localStorage.setItem('cb.agTab', tab); } catch { /* sin almacenamiento */ } };

// «Nuevo crédito» es la pantalla de las agencias (../app.js), metida en su propio lugar de esta misma página: cambiar de
// solapa no carga otra. Se trae recién la primera vez que se abre.
let nuevo = null, nuevoAbierto = false;
async function abrirNuevo() {
  try {
    nuevo ||= import('../app.js?v=20261222b');
    (await nuevo).montarMostrador(S.ag.datos?.ajustes, alAprobar);
  } catch (e) { console.error(e); nuevo = null; nuevoAbierto = false; $('#nuevo').innerHTML = vacio('No se pudo abrir', 'Revisá la conexión y volvé a tocar la solapa.'); }
}
/** El crédito aprobado ya está en Solicitudes, para sacar la prenda y los contratos. */
function alAprobar(fallaron) {
  S.ag.tab = 'solicitudes'; S.ag.carpeta = 'aprobadas'; S.ag.abierta = ''; recordar('solicitudes');
  toast(fallaron.length ? `Crédito aprobado, pero no se pudo guardar: ${fallaron.join(', ')}` : 'Crédito aprobado. Ya podés generar la prenda y los contratos.');
  render(); window.scrollTo({ top: 0 });
  // Se abre sola la que se acaba de aprobar: lo que sigue es sacar la prenda y los contratos.
  cargarAgencias().then(() => {
    const G = S.ag, ultima = (G.datos?.solicitudes || []).filter((x) => x.agencia_id === MOSTRADOR).sort((x, y) => new Date(y.momento) - new Date(x.momento))[0];
    if (ultima && G.tab === 'solicitudes' && !G.abierta) { G.abierta = ultima.id; render(); }
  });
}

// `main` no se imprime: la hoja de «Cotización rápida» y de «Vehículos» va aparte, y solo la de la solapa a la vista.
function pintarHoja() {
  const t = S.ag.tab;
  $('#hojaPanel').innerHTML = t === 'rapida' && S.ag.rap.res ? hojaRapida(S.ag.rap.res)
    : t === 'vehiculos' && S.ag.datos ? hojaVehiculo(S.ag.veh, S.ag.datos.ajustes) : '';
}

function render() {
  if (S.pantalla !== 'listo') return;
  const main = $('#main'), foco = guardarFoco(main), esNuevo = S.ag.tab === 'nuevo';
  const corrido = main.querySelector('.es-cols')?.scrollLeft || 0; // las columnas de Estadísticas quedan donde estaban
  $('#tabs').innerHTML = htmlPestanas(S.ag.datos, S.ag);
  $('#nuevo').hidden = !esNuevo;
  main.hidden = esNuevo;
  main.innerHTML = esNuevo ? '' : vistaAgencias();
  if ((S.ag.tab === 'solicitudes' || S.ag.tab === 'agencias' || S.ag.tab === 'estadisticas' || (S.ag.tab === 'chats' && S.ag.chat.nuevo)) && S.ag.datos && !S.ag.logos && !S.ag.logosPidiendo) cargarLogos();
  if (!esNuevo) nuevoAbierto = false;
  else if (!nuevoAbierto && S.ag.datos) { nuevoAbierto = true; abrirNuevo(); }
  else if (!S.ag.datos) {
    if (!S.ag.cargando && !S.ag.error) setTimeout(cargarAgencias);
    if (S.ag.error) { main.hidden = false; main.innerHTML = vistaAgencias(); }
  }
  pintarHoja();
  if (S.ag.tab === 'vehiculos' && S.ag.datos) {
    // Cada lista muestra lo que está elegido (si no, una versión del fondo queda fuera de vista).
    main.querySelectorAll('.va-lista').forEach((l) => {
      const x = l.querySelector('.elegida');
      if (x) l.scrollTop = Math.max(0, x.offsetTop - l.clientHeight / 2);
    });
  }
  const cols = main.querySelector('.es-cols'); if (cols) cols.scrollLeft = corrido;
  // Las barras se dibujan sin estilos en línea (la política de seguridad no los deja): el ancho va después.
  main.querySelectorAll('[data-ancho]').forEach((el) => { el.style.width = Math.max(0, Math.min(100, +el.dataset.ancho || 0)) + '%'; });
  const n = S.ag.pend + (S.ag.chat.atencion || 0);
  document.title = `${n ? `(${n}) ` : ''}Panel máster · Mutual Bell`;
  devolverFoco(foco);
}

function mostrar(pantalla) {
  // Al salir (o si la sesión se cae) con «Nuevo crédito» ya usado, se recarga la página: así no queda en memoria nada
  // del cliente, ni una consulta a medio camino que lo vuelva a escribir.
  if (S.pantalla === 'listo' && pantalla !== 'listo' && nuevo) { cargados.clear(); location.reload(); return; }
  S.pantalla = pantalla;
  const enApp = pantalla === 'listo';
  $('#vApp').hidden = !enApp;
  $('#vIngreso').hidden = enApp;
  $('#cabDer').hidden = !enApp;
  if (enApp) { $('#vIngreso').innerHTML = ''; render(); cargarAgencias(); cargarConectadas(); return; }
  const tab = S.ag.tab;
  $('#tabs').innerHTML = ''; $('#main').innerHTML = '';
  $('#toast').hidden = true; $('#toast').textContent = ''; // el aviso puede nombrar a un cliente
  cargados.clear();
  S.ag = { ...agVacio(), tab }; // al salir no queda nada de otra sesión
  renderIngreso();
}

function renderIngreso() {
  const c = $('#vIngreso'), email = esc(D.usuario?.email || '');
  const error = '<p class="error" id="i_error" role="alert" hidden></p>';
  const caja = (h) => { c.innerHTML = `<section class="card ingreso">${h}</section>`; };
  if (S.pantalla === 'ingreso') {
    caja(`<h2>Acceso de la Mutual</h2><form id="fIngreso" novalidate>
      <label class="f">Email<input id="i_email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false"></label>
      <div class="f"><label for="i_clave">Contraseña</label><span class="clave-caja"><input id="i_clave" type="password" autocomplete="current-password" autocorrect="off" autocapitalize="none" spellcheck="false"><button type="button" class="ojo" aria-label="Mostrar la contraseña" aria-pressed="false"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path class="tachado" d="M4 4l16 16"/></svg></button></span></div>
      ${error}<button class="btn primary" type="submit">Ingresar</button></form>
      <p class="hint">Entrá con tu usuario de la Mutual. <a href="../?agencia=1">Entrar como agencia</a></p>`);
    $('#i_email').focus();
  } else if (S.pantalla === 'clave-temporal') {
    caja(`<h2>Elegí tu contraseña</h2><form id="fClave" novalidate>
      <input type="email" autocomplete="username" value="${email}" hidden>
      <label class="f">Contraseña nueva (${CLAVE_MIN} caracteres o más)<input id="n_clave" type="password" autocomplete="new-password"></label>
      <label class="f">Repetila<input id="n_clave2" type="password" autocomplete="new-password"></label>
      ${error}<button class="btn primary" type="submit">Guardar contraseña</button></form>`);
  } else if (S.pantalla === 'sin-acceso') {
    caja(`<h2>Esta cuenta no es de la Mutual</h2><p class="hint">Ingresaste como ${email}. El panel máster es solo para la Mutual.</p>
      <div class="actions"><button class="btn" data-ing="salir">Cerrar sesión</button><a class="btn" href="../?agencia=1">Ir al cotizador</a></div>`);
  } else if (S.pantalla === 'sin-red') {
    caja('<h2>No se pudo conectar</h2><p class="hint">Revisá tu conexión a internet.</p><button class="btn primary" data-ing="reintentar">Reintentar</button>');
  } else caja(`<h2>No se pudo abrir el panel</h2><p class="hint">${esc(S.falla || 'Probá de nuevo desde su propia pestaña.')}</p>`);
}
const errorIngreso = (t) => { const e = $('#i_error'); if (e) { e.textContent = t; e.hidden = false; } };

function vistaAgencias() {
  const G = S.ag;
  if (!G.datos && !G.cargando && !G.error) setTimeout(cargarAgencias); // fuera del dibujo: cargar vuelve a dibujar
  if (!G.datos) {
    return G.error ? `${vacio('No se pudo abrir', G.error)}<div class="actions"><button class="btn" data-a="ag-recargar">Probar de nuevo</button></div>`
      : vacio('Cargando…', 'Las solicitudes, las agencias y los parámetros.');
  }
  const pend = G.datos.solicitudes.filter(solicitudAbierta).length, sinLeer = G.bandeja?.sin_leer.length || 0;
  // El estado va debajo de las solapas, para que las solapas no se muevan de lugar.
  const estado = G.tab === 'solicitudes' ? `<p class="hint m0" id="sub">${sinLeer ? `<b>${sinLeer} sin leer</b> · ` : ''}${esc(pend ? cuantos(pend, 'solicitud espera respuesta', 'solicitudes esperan respuesta') : 'Ninguna espera respuesta')} · el cotizador está ${G.datos.ajustes?.habilitado ? 'habilitado' : 'apagado'}</p>` : '';
  return estado + htmlAgencias(G.datos, { ...G, vistas: { vehiculos: htmlVehiculos, rapida: htmlRapida, directa: (D, ag) => htmlDirecta(D, ag, circulo) } });
}

async function cargarAgencias() {
  const G = S.ag;
  if (G.cargando) return;
  G.cargando = true; G.error = '';
  try {
    // La bandeja se lee antes: si justo entra algo, en la próxima mirada figura como novedad y no se pierde.
    const bandeja = await leerBandeja();
    G.datos = await leerAgencias();
    G.bandeja = bandeja;
    G.p = parametrosEnTexto(G.datos.ajustes || {});
    G.pend = bandeja ? bandeja.entrada : G.datos.solicitudes.filter(solicitudAbierta).length;
    if (G.abierta && !G.datos.solicitudes.some((x) => x.id === G.abierta)) G.abierta = ''; // la eliminó otra persona
    await cargarChats(false);
  } catch (e) {
    G.error = /PGRST205|42P01|does not exist/i.test(`${e.code} ${e.message}`) ? 'Falta activar el cotizador de agencias en la base. Avisale a Claude.' : mensaje(e, 'no se pudo leer');
  }
  G.cargando = false;
  render();
  if (G.tab === 'estadisticas') cargarEstadisticas(); // la solapa se recuerda: si se abrió en esa, se calcula al entrar
}

/** Los logos se piden solo donde se ven: Solicitudes, Agencias y «Nueva conversación». Si fallan, quedan las iniciales. */
async function cargarLogos() {
  const G = S.ag;
  G.logosPidiendo = true;
  try { G.logos = Object.fromEntries((await logosAgencias()).map((x) => [x.agencia_id, x.logo])); }
  catch (e) { console.error(e); return; } // `logosPidiendo` queda puesto para no insistir en cada redibujo: «Actualizar» o volver a entrar lo reintenta
  G.logosPidiendo = false;
  if (S.ag === G) render();
}

async function elegirLogo(id, archivo) {
  const G = S.ag, ag = (G.datos?.agencias || []).find((x) => x.id === id);
  if (!ag) return;
  try {
    const img = await abrirImagen(archivo), modo = modoSugerido(img);
    if (S.ag !== G) return;
    G.logo = { id, nombre: ag.nombre, img, modo, url: armarLogo(img, modo) };
  } catch (e) { toast(e.message); return; }
  G.logoBorrar = '';
  render();
  $('#logoNuevo')?.scrollIntoView({ block: 'start' });
}

async function cargarEstadisticas() {
  const E = S.ag.est, dias = E.dias;
  E.filas = null; E.error = ''; E.tablero = null; E.errorTablero = ''; render();
  // El resumen se calcula aparte: si falla, las otras dos vistas siguen andando.
  leerTablero(dias).then((d) => { if (E.dias === dias) { E.tablero = calcularTablero(d, S.ag.datos?.agencias || [], dias); render(); } })
    .catch((e) => { if (E.dias === dias) { E.errorTablero = mensaje(e, 'no se pudo calcular el resumen'); render(); } });
  try { const f = await estadisticasAgencias(dias); if (E.dias === dias) E.filas = f; }
  catch (e) { E.error = /PGRST202|42883|does not exist/i.test(`${e.code} ${e.message}`) ? 'Falta activar las estadísticas en la base. Avisale a Claude.' : mensaje(e, 'no se pudieron calcular las estadísticas'); }
  render();
}

/** Abre una solicitud de la bandeja y la da por leída, hasta la novedad que se está viendo (solo para quien la abre). */
async function abrirSolicitud(id) {
  const G = S.ag, x = G.datos?.solicitudes.find((y) => y.id === id);
  if (!x) return;
  G.abierta = id; G.borrar = '';
  if (G.gen?.id !== id) G.gen = null;
  await marcarLeida(x, true);
  render(); window.scrollTo({ top: 0 });
  $('#solVolver')?.focus({ preventScroll: true });
}
async function marcarLeida(x, leida) {
  const G = S.ag, B = G.bandeja;
  if (!B || B.sin_leer.includes(x.id) !== leida) return;
  const antes = B.sin_leer;
  const poner = (xs) => { B.sin_leer = xs; G.pend = B.entrada = G.datos.solicitudes.filter((y) => y.estado === 'pendiente' || xs.includes(y.id)).length; };
  poner(leida ? antes.filter((i) => i !== x.id) : [...antes, x.id]);
  try { await marcarSolicitudLeida(x.id, leida, leida ? x.novedad : null); }
  catch (e) { poner(antes); toast(mensaje(e, 'no se pudo guardar')); }
}

/** La bandeja de solicitudes y los chats sin atender: el aviso de la solapa. Si cambió algo, se redibuja. */
async function contarPendientes() {
  if (S.pantalla !== 'listo') return;
  const [b, r] = await Promise.all([leerBandeja(), chatResumen()]);
  const n = b ? b.entrada : await contarSolicitudes(), B = S.ag.bandeja;
  // También cambia sin que cambie la cuenta: por ejemplo, documentos nuevos en una que ya estaba sin leer.
  const firma = (y) => (y ? `${y.ultima}|${y.entrada}|${[...y.sin_leer].sort()}` : '');
  const otra = !!b && firma(b) !== firma(B);
  const atencion = r ? r.atencion || 0 : S.ag.chat.atencion;
  if (!otra && n === S.ag.pend && atencion === S.ag.chat.atencion) return;
  const nuevoChat = atencion !== S.ag.chat.atencion, nuevasSol = otra || n !== S.ag.pend;
  S.ag.pend = n; S.ag.chat.atencion = atencion;
  if (S.vista === 'agencias' && nuevasSol) cargarAgencias(); // solicitudes nuevas: se vuelve a leer todo
  else if (S.vista === 'agencias' && S.ag.tab === 'chats' && nuevoChat) { await cargarChats(true); render(); }
  else render();
}

// ── Chats de las agencias ──
/** La lista de conversaciones (y, si hay una abierta, sus mensajes). Un error no tira abajo el resto de la vista. */
async function cargarChats(silencioso) {
  const C = S.ag.chat;
  try {
    const r = await chatsAgencias();
    C.lista = r.chats || []; C.atencion = r.atencion || 0; C.espera = r.espera || 0; C.error = '';
    if (C.hilo) {
      const v = await verChat(C.hilo.id);
      C.hilo = v.chat; C.mensajes = v.mensajes || [];
    }
  } catch (e) {
    if (!silencioso) C.error = e.codigo === 'accion' || e.status === 400 ? 'El chat todavía no está publicado en la función. Avisale a Claude.' : mensaje(e, 'no se pudo leer el chat');
  }
  if (S.ag.tab === 'chats' && C.push === 'cargando') revisarAvisos();
}

async function abrirHiloAgencia(id) {
  const C = S.ag.chat;
  try {
    const v = await verChat(id);
    C.hilo = v.chat; C.mensajes = v.mensajes || []; C.texto = ''; C.error = ''; C.borrar = false;
  } catch (e) { C.error = mensaje(e, 'no se pudo abrir la conversación'); }
  await contarPendientes();
  render();
  const m = $('#agMsgs'); if (m) m.scrollTop = m.scrollHeight;
}

const chatEnBlanco = (sel = []) => ({ sel, texto: '', enviando: false, confirmar: false, van: 0, total: 0, error: '' });

/** Manda el mensaje de «Nueva conversación» a los elegidos, de a uno (la función abre o continúa cada conversación).
 *  Los que fallan quedan elegidos, con el texto, para reintentar solo esos: así a nadie le llega dos veces. */
async function enviarNuevoChat() {
  const G = S.ag, N = G.chat.nuevo;
  if (!N || N.enviando) return;
  const texto = String(N.texto || '').trim();
  const elegidos = destinatariosChat(G.datos).filter((d) => N.sel.includes(d.id));
  if (!elegidos.length || !texto) return;
  Object.assign(N, { enviando: true, confirmar: false, error: '', van: 0, total: elegidos.length });
  const fallaron = [];
  let enviados = 0, motivo = '', chat = '';
  for (const [i, d] of elegidos.entries()) {
    // Si la persona salió de este formulario, no se sigue mandando a sus espaldas.
    if (G.chat.nuevo !== N) { toast(`El envío se cortó: llegó a ${enviados} de ${elegidos.length}`); return; }
    N.van = i + 1; render();
    try { chat = (await iniciarChat(d.id, texto)).chat; enviados++; } catch (e) {
      motivo = mensaje(e, 'no se pudo iniciar la conversación');
      // Con el chat apagado o la sesión caída van a fallar todos: no se insiste.
      if (e.codigo === 'chat_apagado' || e.status === 401) { fallaron.push(...elegidos.slice(i)); break; }
      fallaron.push(d);
    }
  }
  if (!fallaron.length && elegidos.length === 1) { G.chat.nuevo = null; toast('Mensaje enviado'); await abrirHiloAgencia(chat); return; }
  if (!fallaron.length) { G.chat.nuevo = null; toast(`Mensaje enviado a ${enviados} destinatarios`); }
  else {
    N.enviando = false; N.sel = fallaron.map((d) => d.id);
    N.error = elegidos.length === 1 ? motivo
      : `Se envió a ${enviados} de ${elegidos.length}. Faltó: ${fallaron.map((d) => d.nombre).join(', ')} (${motivo}). Quedaron elegidas para reintentar; si el problema fue la conexión, mirá antes sus conversaciones.`;
  }
  await cargarChats(true); await contarPendientes(); render();
}

/** El botón «Chat» de la ficha de una agencia: pasa a Chats y abre su conversación sin cerrar (si tiene varias, la que
 *  pide atención y, si ninguna, la última que se movió). Sin ninguna, deja «Nueva conversación» lista para escribir. */
async function chatDeAgencia(agenciaId) {
  const G = S.ag, C = G.chat;
  G.agElegida = ''; G.logoBorrar = ''; G.logo = null; G.msg = ''; G.tab = 'chats'; C.hilo = null; C.nuevo = null; C.error = '';
  recordar(G.tab); render(); window.scrollTo({ top: 0 });
  revisarAvisos();
  await cargarChats(false);
  // Mientras se leía, la persona pudo irse a otra solapa o abrir otra cosa: no se le cambia la pantalla.
  if (G.tab !== 'chats' || C.hilo || C.nuevo) return;
  if (C.error) { render(); return; }
  const abiertas = (C.lista || []).filter((c) => c.agencia_id === agenciaId && c.estado !== 'cerrado');
  const abierta = abiertas.find((c) => c.estado === 'espera' || c.sin_leer_mutual) || abiertas[0];
  if (abierta) { await abrirHiloAgencia(abierta.id); return; }
  // Con más de un vendedor no se adivina a quién: se toca su tarjeta.
  const activos = (G.datos?.vendedores || []).filter((v) => v.agencia_id === agenciaId && v.activo);
  C.nuevo = chatEnBlanco(activos.length === 1 ? [activos[0].id] : []);
  render();
  const t = document.querySelector('.ag-nuevo-chat textarea');
  if (t) { t.scrollIntoView({ block: 'center' }); if (C.nuevo.sel.length) t.focus({ preventScroll: true }); }
}

// ── Avisos al celular (Web Push). El service worker (sw.js) los muestra; la función los manda. ──
const deB64u = (x) => Uint8Array.from(atob(String(x).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (String(x).length % 4)) % 4)), (c) => c.charCodeAt(0));
const sePuedeAvisar = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
/** El service worker puede no quedar listo nunca (si no se pudo registrar): se espera un rato y se avisa, sin quedarse «revisando». */
const swListo = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('sin service worker')), 8000))]);
/** Al entrar a Chats, aunque el panel haya abierto en otra solapa: las conversaciones al día y cómo están los avisos. */
async function entrarAChats() {
  revisarAvisos();
  await cargarChats(true);
  if (S.ag.tab === 'chats') render();
}
/** Mira cómo está este dispositivo: no puede, bloqueado, sin activar o activado. */
async function revisarAvisos() {
  const C = S.ag.chat;
  let estado = 'no';
  try {
    if (sePuedeAvisar()) {
      if (Notification.permission === 'denied') estado = 'denegado';
      else estado = (await (await swListo()).pushManager.getSubscription()) ? 'activo' : 'inactivo';
    }
  } catch { estado = 'error'; }
  if (C.push !== estado) { C.push = estado; render(); }
}
async function activarAvisos() {
  const C = S.ag.chat;
  C.pushMsg = '';
  try {
    if ((await Notification.requestPermission()) !== 'granted') { C.pushMsg = 'No diste el permiso: los avisos quedaron apagados.'; await revisarAvisos(); render(); return; }
    const reg = await swListo();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64u(await claveAvisos()) });
    await registrarAvisos(sub.toJSON(), navigator.userAgent);
    C.push = 'activo'; C.pushMsg = 'Listo: avisos activados. Probalos con «Mandarme un aviso de prueba».';
  } catch (e) { C.pushMsg = mensaje(e, 'no se pudieron activar los avisos'); await revisarAvisos(); }
  render();
}
async function quitarAvisosAca() {
  const C = S.ag.chat;
  try {
    const sub = await (await swListo()).pushManager.getSubscription();
    if (sub) { await quitarAvisos(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
    C.push = 'inactivo'; C.pushMsg = 'Avisos desactivados en este dispositivo.';
  } catch (e) { C.pushMsg = mensaje(e, 'no se pudieron desactivar'); }
  render();
}
async function probarAvisosAca() {
  const C = S.ag.chat;
  try {
    const r = await probarAvisos();
    C.pushMsg = r.enviados ? 'Aviso enviado: tendría que llegarte en unos segundos.' : r.celulares ? 'No se pudo entregar el aviso. Desactivá y volvé a activar los avisos en este celular.' : 'Esta cuenta no tiene celulares registrados todavía.';
  } catch (e) { C.pushMsg = mensaje(e, 'no se pudo mandar el aviso de prueba'); }
  render();
}

/** «Descargar todo en un PDF»: los documentos de la solicitud, con enlaces recién pedidos, en un solo archivo. */
async function pdfDeSolicitud(id) {
  const sol = S.ag.datos?.solicitudes.find((x) => x.id === id);
  if (!sol) return;
  toast('Armando el PDF con los documentos…');
  try {
    const archivos = await documentosSolicitud(id);
    const bajarArchivo = async (url) => {
      if (!url) throw new Error('sin enlace');
      const r = await fetch(url);
      if (!r.ok) throw new Error('archivo ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    };
    const { pdfSolicitud } = await import('./unirpdf.js?v=20261221b');
    const { bytes, problemas } = await pdfSolicitud(sol, archivos, bajarArchivo, { hoy: hoy() });
    const nombre = String(sol.denominacion || sol.cuit || 'cliente').replace(/[\\/:*?"<>|]+/g, ' ').trim();
    const archivo = `${hoy().slice(2).replace(/-/g, '')} - Solicitud de crédito - ${nombre}.pdf`;
    if (!(await entregar(new Blob([bytes], { type: 'application/pdf' }), archivo))) return;
    toast(problemas.length ? `PDF listo, pero no se pudo incluir: ${problemas.join(', ')}` : `PDF listo: ${archivo}`);
  } catch (e) { console.error(e); toast(mensaje(e, 'no se pudo armar el PDF')); }
}

// ---- Documentación del Registro del Automotor: Formulario 03 y contratos de prenda (solo los datos, sobre papel oficial) ----
const AJUSTE_PRENDA = 'cb.prendaAjuste';
// PRENDA y CONTRATOS comparten los datos de cada solicitud (pedido de la persona, 28/11/2026): lo que se completa en una
// pantalla ya está en la otra. Lo del vehículo queda además guardado en este dispositivo (se borra al cerrar sesión o al
// eliminar la solicitud); el resto, mientras el panel siga abierto.
const cargados = new Map(); // id → { p, lectura, propios }
const VEHICULO = 'cb.prendaVehiculo.';
const leerVehiculo = (id) => { try { return JSON.parse(localStorage.getItem(VEHICULO + id) || 'null'); } catch { return null; } };
function guardarVehiculo(g) { try { localStorage.setItem(VEHICULO + g.id, JSON.stringify(g.p.vehiculo)); } catch { /* sin almacenamiento */ } }
function olvidarCargados(id) {
  if (id) cargados.delete(id); else cargados.clear();
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(VEHICULO) && (!id || k === VEHICULO + id)) localStorage.removeItem(k); } catch { /* sin almacenamiento */ }
}
function abrirGenerar(id, tipo) {
  const sol = S.ag.datos?.solicitudes.find((x) => x.id === id);
  if (!sol) return;
  if (S.ag.gen && S.ag.gen.id === id && S.ag.gen.tipo === tipo) { S.ag.gen = null; render(); return; }
  let aj = {}; try { aj = JSON.parse(localStorage.getItem(AJUSTE_PRENDA) || '{}'); } catch { /* sin almacenamiento */ }
  let C = cargados.get(id);
  if (!C) {
    C = { p: datosDeSolicitud(sol, hoy()), lectura: undefined, propios: { titulo: [], dni: [], preparando: 0, error: '', guardados: 0 } };
    Object.assign(C.p.vehiculo, leerVehiculo(id) || {});
    // Los gastos de prenda de la hoja interna: los guardados con el crédito o recalculados con los parámetros (interna.js).
    C.p.liquidacion = liquidacionDe(sol, S.ag.datos?.ajustes);
    cargados.set(id, C);
  }
  S.ag.gen = { id, tipo, p: C.p, lectura: C.lectura, propios: C.propios, bancoPuesto: C.bancoPuesto, firmantes: S.ag.datos?.ajustes?.firmantes, dx: aj.dx ?? '', dy: aj.dy ?? '', sinOriginal: false, sinCopia: false };
  render();
  document.querySelector('.ag-gen-panel')?.scrollIntoView({ block: 'nearest' });
  if (tipo === 'contratos') completarBanco(id);
}
/**
 * El banco del recibo, por el CBU: sus tres primeras cifras son el número del banco en el BCRA, y la lista de bancos es la
 * misma de «Cheques denunciados». Solo si el casillero está vacío; si la lista no llega, queda en blanco.
 */
async function completarBanco(id) {
  const C = cargados.get(id), dep = C?.p.deposito;
  if (!dep || String(dep.banco || '').trim() || !codigoBancoCbu(dep.cbu)) return;
  let lista;
  try { lista = await entidadesCheques(); } catch { return; }
  const nombre = bancoDelCbu(dep.cbu, lista);
  if (!nombre || String(dep.banco || '').trim()) return; // mientras tanto se escribió a mano: manda eso
  dep.banco = nombre; C.bancoPuesto = true;
  const g = S.ag.gen;
  if (!g || g.id !== id) return;
  g.bancoPuesto = true;
  const el = document.querySelector('[data-k="ag.gen.p.deposito.banco"]');
  if (el && !el.value) el.value = nombre;
  const f = $('#genFaltan'); if (f) f.innerHTML = htmlFaltanGen(g);
}
/** El título y el DNI que carga la Mutual por si la agencia no los subió: quedan elegidos hasta tocar «Leer». */
async function agregarPropios(grupo, files) {
  const g = S.ag.gen, P = g?.propios;
  if (!P?.[grupo] || g.leyendo) return;
  P.error = ''; P.guardados = 0;
  for (const f of files) {
    if (P[grupo].length >= MAX_POR_GRUPO) { P.error = `Van hasta ${MAX_POR_GRUPO} archivos en cada recuadro.`; break; }
    P.preparando++; render();
    try { P[grupo].push(await prepararArchivo(f)); } catch (e) { P.error = e.message; }
    P.preparando--;
  }
  render();
}
/** Los guarda en la solicitud, de a uno. El que se guardó sale de la lista: si uno falla, «Leer» sigue desde ese y no repite. */
async function guardarPropios(g) {
  const P = g.propios, total = GRUPOS_MUTUAL.reduce((n, [k]) => n + P[k].length, 0);
  if (!total) return;
  P.guardados = 0;
  try {
    for (const [k, titulo] of GRUPOS_MUTUAL) {
      while (P[k].length) {
        g.progreso = `Guardando archivo ${P.guardados + 1} de ${total}…`; render();
        const f = P[k][0];
        await subirDocMostrador(g.id, new File([f], `${titulo} - ${f.name}`.slice(0, 120), { type: f.type }));
        P[k].shift(); P.guardados++;
      }
    }
  } finally {
    g.progreso = '';
    if (P.guardados) { S.ag.docs.delete(g.id); await cargarAgencias(); } // la lista de documentos de la ficha, al día
  }
}
/** «Leer documentos»: guarda lo que cargó la Mutual; después la función lee el título y el DNI de la solicitud, y lo leído completa los campos vacíos y queda para revisar. */
async function leerDocumentosGen() {
  const g = S.ag.gen; if (!g || g.leyendo || g.propios.preparando) return;
  const sol = S.ag.datos?.solicitudes.find((x) => x.id === g.id);
  g.leyendo = true; g.lecturaError = ''; render();
  try {
    await guardarPropios(g);
    render();
    const l = await leerDocumentos(g.id);
    const lectura = aplicarLectura(g.p, l, sol); // completa los datos compartidos, aunque se haya cambiado de pantalla
    guardarVehiculo(g);
    const C = cargados.get(g.id);
    if (C) C.lectura = lectura;
    g.lectura = lectura;
    if (S.ag.gen && S.ag.gen !== g && S.ag.gen.id === g.id) S.ag.gen.lectura = lectura;
  } catch (e) { g.lecturaError = mensaje(e, 'no se pudieron leer los documentos'); }
  g.leyendo = false; render();
}
const mm = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
function datosListos(g) {
  const p = conDomicilioDelDeudor(g.p);
  for (const k of ['monto', 'cuotas', 'cuota', 'tna']) {
    if (k === 'tna' && String(p[k] ?? '').trim() === '-') continue; // el guion se imprime tal cual
    p[k] = Number(String(p[k] ?? '').replace(',', '.')) || 0;
  }
  if (!p.vencimientos) p.vencimientos = textoVencimientos(p);
  if (p.fecha) p.fecha = String(p.fecha);
  return p;
}
async function generarFormularios() {
  const g = S.ag.gen; if (!g) return;
  const cuales = g.tipo === 'prenda' ? ['f03'] : g.sinOriginal && !g.sinCopia ? ['b'] : g.sinCopia && !g.sinOriginal ? ['a'] : ['a', 'b'];
  try {
    localStorage.setItem(AJUSTE_PRENDA, JSON.stringify({ dx: g.dx, dy: g.dy }));
  } catch { /* sin almacenamiento */ }
  try {
    let { bytes } = await armarFormularios(datosListos(g), { dx: mm(g.dx), dy: mm(g.dy), hoy: hoy(), cuales, firmantes: S.ag.datos?.ajustes?.firmantes });
    // Los CONTRATOS llevan al final, en el mismo PDF, la hoja a continuación y el anexo para salvar correcciones (09/12/2026).
    if (g.tipo !== 'prenda') bytes = await agregarHojaInterna(await agregarHojas(bytes, datosListos(g), S.ag.datos?.ajustes?.firmantes), datosListos(g));
    if (g.tipo !== 'prenda') {
      bytes = await agregarConstancia(bytes, await cargarConstancia());
      if (hoy() > VIGENCIA_CONSTANCIA) toast('Ojo: la constancia de ARCA que va en el PDF venció el ' + VIGENCIA_CONSTANCIA.split('-').reverse().join('/') + '. Pedime que la cambie por la nueva.');
    }
    const nombre = String(g.p.deudor?.nombre || 'deudor').replace(/[\\/:*?"<>|]+/g, ' ').trim();
    const etiqueta = g.tipo === 'prenda' ? 'Formulario 03' : cuales.length === 2 ? 'Contratos de prenda' : cuales[0] === 'a' ? 'Contrato de prenda' : 'Contrato de prenda copia no negociable';
    const dia = hoy().slice(2).replace(/-/g, ''), archivo = `${dia} - ${etiqueta} - ${nombre}.pdf`;
    const otro = (bytes2, titulo) => ({ blob: new Blob([bytes2], { type: 'application/pdf' }), archivo: `${dia} - ${titulo} - ${nombre}.pdf` });
    // Deudor casado/a: con la PRENDA sale también el asentimiento conyugal, en un PDF aparte porque va en papel común.
    // Con los CONTRATOS, la solicitud de ayuda económica y el recibo (09/12/2026), también en papel común.
    const otros = g.tipo === 'prenda' ? (g.p.deudor?.estadoCivil === 'casado' ? [otro(await armarAsentimiento(datosListos(g), S.ag.datos?.ajustes?.firmantes), 'Asentimiento conyugal')] : [])
      : [otro(await armarRecibo(datosListos(g)), 'Solicitud y recibo')];
    if (!(await entregar(new Blob([bytes], { type: 'application/pdf' }), archivo, otros))) return;
    toast(g.tipo !== 'prenda' ? `Listos dos PDF: ${cuales.length === 2 ? 'los contratos (van' : 'el contrato (va'} sobre los formularios oficiales en blanco, y las tres últimas hojas en papel común) y la solicitud de ayuda económica con el recibo (dos hojas A4 comunes).`
      : otros.length ? `Listos dos PDF: el Formulario 03 (va sobre el formulario oficial en blanco) y el asentimiento conyugal (papel común).` : `PDF listo: ${archivo}. Imprimilo sobre los formularios oficiales en blanco.`);
  } catch (e) { console.error(e); toast('No se pudo armar el PDF'); }
}

// Hoja de prueba (21/12/2026): siempre sin corrimiento, para medir lo que corre la impresora y recién después cargar el ajuste.
async function descargarHojaDePrueba() {
  try {
    const bytes = await hojaDePrueba();
    await entregar(new Blob([bytes], { type: 'application/pdf' }), `Hoja de prueba de impresion ${hoy().slice(2).replace(/-/g, '')}.pdf`);
  } catch (e) { console.error(e); toast('No se pudo armar la hoja de prueba'); }
}

async function accionAgencias(act, b) {
  const G = S.ag, id = b.dataset.id;
  if (act === 'ag-recargar') { G.error = ''; G.logos = null; G.logosPidiendo = false; await cargarAgencias(); return; }
  if (act === 'ag-ir-chats') { G.tab = 'chats'; G.chat.hilo = null; verVista('agencias'); return; }
  if (act === 'ag-chat-agencia') { await chatDeAgencia(id); return; }
  if (act === 'ag-chat-abrir') { await abrirHiloAgencia(id); return; }
  if (act === 'ag-chat-volver') { G.chat.hilo = null; G.chat.borrar = false; G.chat.error = ''; await cargarChats(true); render(); return; }
  if (act === 'ag-chat-nuevo') { const C = G.chat; if (C.nuevo?.enviando) return; C.nuevo = C.nuevo ? null : chatEnBlanco(); render(); return; }
  if (act === 'ag-chat-destino' || act === 'ag-chat-todas') {
    const N = G.chat.nuevo;
    if (!N || N.enviando) return;
    const todos = destinatariosChat(G.datos).map((d) => d.id);
    if (act === 'ag-chat-todas') N.sel = todos.every((x) => N.sel.includes(x)) ? [] : todos;
    else N.sel = N.sel.includes(id) ? N.sel.filter((x) => x !== id) : [...N.sel, id];
    N.confirmar = false; N.error = ''; render();
    document.querySelector(act === 'ag-chat-todas' ? '[data-a="ag-chat-todas"]' : `.ag-dest[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (act === 'ag-chat-iniciar') {
    const N = G.chat.nuevo;
    if (!N || N.enviando) return;
    const n = destinatariosChat(G.datos).filter((d) => N.sel.includes(d.id)).length;
    if (!n) { N.error = 'Elegí a quién escribirle.'; render(); return; }
    if (!String(N.texto || '').trim()) { N.error = 'Escribí el mensaje.'; render(); return; }
    if (n === 1) { await enviarNuevoChat(); return; }
    // A varios se pide confirmación, con la lista de conversaciones al día (para avisar las que esperan respuesta).
    await cargarChats(true);
    N.confirmar = true; N.error = ''; render();
    document.querySelector('[data-a="ag-chat-confirmar"]')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (act === 'ag-chat-confirmar') { await enviarNuevoChat(); return; }
  if (act === 'ag-chat-no-enviar') { const N = G.chat.nuevo; if (N) { N.confirmar = false; render(); } return; }
  if (act === 'ag-chat-borrar-fila-preguntar' || act === 'ag-chat-borrar-fila-no') { G.chat.borrarFila = act === 'ag-chat-borrar-fila-preguntar' ? id : ''; render(); return; }
  if (act === 'ag-chat-borrar-fila') {
    try { await eliminarChat(id); } catch (e) { G.chat.error = mensaje(e, 'no se pudo eliminar la conversación'); G.chat.borrarFila = ''; render(); return; }
    G.chat.borrarFila = ''; G.chat.error = ''; toast('Conversación eliminada');
    await cargarChats(true); await contarPendientes(); render(); return;
  }
  if (act === 'ag-chat-enviar') {
    const C = G.chat, texto = String(C.texto || '').trim();
    if (!texto) { C.error = 'Escribí la respuesta.'; render(); return; }
    C.enviando = true; C.error = ''; render();
    try {
      await responderChat(id, texto);
      C.texto = '';
      const v = await verChat(id); C.hilo = v.chat; C.mensajes = v.mensajes || [];
      toast('Respuesta enviada');
    } catch (e) { C.error = mensaje(e, 'no se pudo enviar la respuesta'); }
    C.enviando = false;
    await contarPendientes();
    render();
    const m = $('#agMsgs'); if (m) m.scrollTop = m.scrollHeight;
    return;
  }
  if (act === 'ag-chat-cerrar') {
    try { await cerrarChat(id); } catch (e) { G.chat.error = mensaje(e, 'no se pudo cerrar'); render(); return; }
    G.chat.hilo = null; G.chat.texto = ''; toast('Conversación cerrada');
    await cargarChats(true); await contarPendientes(); render(); return;
  }
  if (act === 'ag-chat-borrar-preguntar' || act === 'ag-chat-borrar-no') { G.chat.borrar = act === 'ag-chat-borrar-preguntar'; render(); return; }
  if (act === 'ag-chat-borrar') {
    try { await eliminarChat(id); } catch (e) { G.chat.error = mensaje(e, 'no se pudo eliminar la conversación'); G.chat.borrar = false; render(); return; }
    G.chat.hilo = null; G.chat.texto = ''; G.chat.borrar = false; G.chat.error = ''; toast('Conversación eliminada');
    await cargarChats(true); await contarPendientes(); render(); return;
  }
  if (act === 'ag-push-activar') { await activarAvisos(); return; }
  if (act === 'ag-push-quitar') { await quitarAvisosAca(); return; }
  if (act === 'ag-push-probar') { await probarAvisosAca(); return; }
  if (act === 'ag-elegir') {
    G.agElegida = G.agElegida === id ? '' : id; G.logoBorrar = ''; G.logo = null; G.msg = ''; render();
    const ficha = document.getElementById('agFicha');
    if (ficha) ficha.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (act === 'ag-tab') {
    G.agElegida = ''; G.logoBorrar = ''; G.abierta = '';
    G.tab = b.dataset.tab; G.msg = ''; G.nueva = null; G.borrarCot = ''; G.verCot = ''; G.selCot.clear(); G.chat.hilo = null; G.chat.error = '';
    recordar(G.tab);
    render(); window.scrollTo({ top: 0 }); if (G.tab === 'estadisticas') cargarEstadisticas(); if (G.tab === 'chats') entrarAChats(); return;
  }
  if (act === 'ag-est-vista') { G.est.vista = b.dataset.vista; render(); return; }
  if (act === 'ag-est-sel-a') { G.est.selA = id; render(); $('.es-grupo.activo')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return; }
  if (act === 'ag-est-sel-r') { G.est.selR = id; render(); return; }
  if (act === 'ag-est-dias') { G.est.dias = b.dataset.dias === '' ? null : Number(b.dataset.dias); cargarEstadisticas(); return; }
  if (act === 'ag-sol-abrir') { await abrirSolicitud(id); return; }
  if (act === 'ag-sol-volver' || act === 'ag-sol-noleida') {
    const x = G.datos?.solicitudes.find((y) => y.id === G.abierta);
    if (act === 'ag-sol-noleida' && x) await marcarLeida(x, false);
    G.abierta = ''; G.gen = null; G.borrar = ''; render(); window.scrollTo({ top: 0 });
    if (x) document.querySelector(`.bj-fila[data-id="${CSS.escape(x.id)}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (act === 'ag-carpeta') { G.carpeta = b.dataset.carpeta; render(); document.querySelector(`[data-carpeta="${G.carpeta}"]`)?.focus({ preventScroll: true }); return; }
  if (act === 'ag-docs') {
    G.docs.set(id, { cargando: true }); render();
    try { G.docs.set(id, { lista: await documentosSolicitud(id) }); } catch (e) { G.docs.set(id, { error: mensaje(e, 'no se pudieron buscar los documentos') }); }
    render(); return;
  }
  if (act === 'ag-verificar') {
    // Claude mira los archivos y dice de qué tipo es cada uno; el resultado queda guardado en la solicitud (checklist).
    G.verif.set(id, { cargando: true }); render();
    try {
      const r = await verificarDocumentos(id);
      const sol = G.datos?.solicitudes.find((x) => x.id === id);
      if (sol && r?.verificacion) sol.verificacion = r.verificacion;
      G.verif.delete(id);
    } catch (e) { G.verif.set(id, { error: mensaje(e, 'no se pudieron verificar los documentos') }); }
    render(); return;
  }
  if (act === 'ag-pdf') { await pdfDeSolicitud(id); return; }
  if (act === 'ag-gen-abrir') { await abrirGenerar(id, b.dataset.tipo); return; }
  if (act === 'ag-gen-cerrar') { G.gen = null; render(); return; }
  if (act === 'ag-gen-quitar') { if (G.gen && !G.gen.leyendo) { G.gen.propios[b.dataset.g]?.splice(Number(b.dataset.i), 1); render(); } return; }
  if (act === 'ag-gen-leer') { await leerDocumentosGen(); return; }
  if (act === 'ag-gen-pdf') { await generarFormularios(); return; }
  if (act === 'ag-gen-prueba') { await descargarHojaDePrueba(); return; }
  if (act === 'ag-borrar-preguntar' || act === 'ag-borrar-no') { G.borrar = act === 'ag-borrar-preguntar' ? id : ''; render(); return; }
  if (act === 'ag-borrar') {
    try { await eliminarSolicitud(id); } catch (e) { toast(mensaje(e, 'no se pudo eliminar la solicitud')); return; }
    olvidarCargados(id);
    G.borrar = ''; G.abierta = ''; G.docs.delete(id); delete G.notas[id];
    toast('Solicitud eliminada');
    await cargarAgencias(); return;
  }
  if (act === 'ag-cot-ver' || act === 'ag-cot-ver-no') { G.verCot = act === 'ag-cot-ver' ? id : ''; render(); return; }
  if (act === 'ag-cot-preguntar' || act === 'ag-cot-no') { G.borrarCot = act === 'ag-cot-preguntar' ? id : ''; render(); return; }
  // Casilleros de la lista: uno por fila y uno arriba que tilda o destilda todas (las 200 que se ven).
  if (act === 'ag-cot-sel') { if (G.selCot.has(id)) G.selCot.delete(id); else G.selCot.add(id); G.borrarCot = ''; render(); return; }
  if (act === 'ag-cot-sel-todas') {
    const ids = (G.datos?.cotizaciones || []).map((x) => String(x.id));
    if (ids.length && ids.every((i) => G.selCot.has(i))) G.selCot.clear(); else ids.forEach((i) => G.selCot.add(i));
    G.borrarCot = ''; render(); return;
  }
  if (act === 'ag-cot-borrar') {
    // «sel»: solo las tildadas (y que sigan en la lista).
    const existentes = new Set((G.datos?.cotizaciones || []).map((x) => String(x.id)));
    const elegidas = [...G.selCot].filter((i) => existentes.has(i));
    if (id === 'sel' && !elegidas.length) { G.borrarCot = ''; render(); return; }
    try { await eliminarCotizaciones(id === 'todas' ? null : id === 'sel' ? elegidas : id); } catch (e) { toast(mensaje(e, 'no se pudieron eliminar las cotizaciones')); return; }
    G.borrarCot = ''; G.selCot.clear();
    toast(id === 'todas' ? 'Cotizaciones eliminadas' : id === 'sel' ? (elegidas.length === 1 ? 'Cotización eliminada' : `${elegidas.length} cotizaciones eliminadas`) : 'Cotización eliminada');
    await cargarAgencias(); return;
  }
  if (act === 'ag-pedir' || act === 'ag-pedir-quitar') {
    const texto = act === 'ag-pedir' ? String(G.pedidos[id] || '').trim() : '';
    if (act === 'ag-pedir' && !texto) { toast('Escribí qué documentación falta'); document.querySelector(`[data-k="ag.pedidos.${CSS.escape(id)}"]`)?.focus(); return; }
    b.disabled = true;
    let aviso = null;
    try { aviso = await pedirDocumentos(id, texto); } catch (e) { b.disabled = false; toast(mensaje(e)); return; }
    delete G.pedidos[id];
    toast(!texto ? 'Pedido quitado' : aviso?.enviados ? 'Pedido enviado: le llegó el aviso al celular de la agencia' : 'Pedido enviado: la agencia lo ve en «Mis solicitudes» (no tiene avisos en el celular)');
    await cargarAgencias(); return;
  }
  if (act === 'ag-resolver') {
    const estado = b.dataset.estado;
    let aviso = null;
    try { aviso = await resolverSolicitud(id, estado, String(G.notas[id] || '').trim()); } catch (e) { toast(mensaje(e)); return; }
    delete G.notas[id]; delete G.pedidos[id];
    const avisada = aviso?.enviados ? ': le llegó el aviso al celular de la agencia' : '';
    toast(estado === 'aprobada' ? `Solicitud aprobada${avisada}` : estado === 'rechazada' ? `Solicitud rechazada${avisada}` : estado === 'en_analisis' ? (avisada ? `Solicitud en análisis${avisada}` : 'Solicitud en análisis: la agencia ya lo ve') : 'La solicitud volvió a recibida');
    await cargarAgencias(); return;
  }
  if (act === 'ag-logo-modo') {
    if (!G.logo) return;
    try { G.logo.url = armarLogo(G.logo.img, b.dataset.modo); G.logo.modo = b.dataset.modo; } catch (e) { toast(e.message); }
    render(); return;
  }
  if (act === 'ag-logo-cancelar') { G.logo = null; render(); return; }
  if (act === 'ag-logo-guardar') {
    const L = G.logo;
    if (!L) return;
    try { await guardarLogoAgencia(L.id, L.url); } catch (e) { toast(mensaje(e)); return; }
    G.logos = { ...(G.logos || {}), [L.id]: L.url }; G.logo = null;
    toast('Logo guardado: la agencia lo ve al volver a abrir el cotizador');
    render(); return;
  }
  if (act === 'ag-logo-quitar') {
    if (G.logoBorrar !== id) { G.logoBorrar = id; render(); return; }
    try { await quitarLogoAgencia(id); } catch (e) { toast(mensaje(e)); return; }
    delete G.logos?.[id]; G.logoBorrar = '';
    toast('Logo quitado');
    render(); return;
  }
  if (act === 'ag-activa') {
    const activa = b.dataset.valor === '1';
    try { await activarAgencia(id, activa); } catch (e) { G.msg = mensaje(e); render(); return; }
    G.msg = ''; toast(activa ? 'Agencia activada' : 'Agencia pausada: ya no puede cotizar');
    await cargarAgencias(); return;
  }
  if (act === 'ag-param-guardar') {
    const r = leerParametros(G.p);
    if (r.error) { G.msg = r.error; render(); return; }
    try { await guardarAjustesAgencias(r.fila); } catch (e) { G.msg = mensaje(e); render(); return; }
    G.msg = ''; toast('Parámetros guardados');
    await cargarAgencias(); return;
  }
  if (act === 'ag-crear') {
    const al = G.alta, email = String(al.email || '').trim(), nombre = String(al.nombre || '').trim();
    if (!email || !nombre) { G.msg = 'Completá el nombre y el email.'; render(); return; }
    let r;
    try { r = await crearAgencia(nombre, email, String(al.notas || '').trim()); } catch (e) { G.msg = mensaje(e); render(); return; }
    // La clave solo vive en esta pantalla: no se guarda en el dispositivo y desaparece al cambiar de solapa.
    G.alta = {}; G.msg = ''; G.nueva = { nombre, email: r.email || email, clave: r.clave };
    toast('Agencia creada');
    await cargarAgencias(); return;
  }
  if (act === 'ag-vend-crear') {
    const v = G.vend || {}, email = String(v.email || '').trim(), nombre = String(v.nombre || '').trim(), agencia = String(v.agencia || '');
    if (!agencia) { G.msg = 'Elegí la agencia.'; render(); return; }
    if (!email || !nombre) { G.msg = 'Completá el nombre y el email del vendedor.'; render(); return; }
    let r;
    try { r = await crearVendedor(agencia, nombre, email); } catch (e) { G.msg = mensaje(e); render(); return; }
    const ag = (G.datos?.agencias || []).find((x) => x.id === agencia);
    G.vend = { agencia }; G.msg = ''; G.nueva = { nombre: `${nombre} (${ag?.nombre || 'agencia'})`, email: r.email || email, clave: r.clave, vendedor: true };
    toast('Vendedor creado');
    await cargarAgencias(); return;
  }
  if (act === 'ag-vend-activo') {
    const activo = b.dataset.valor === '1';
    try { await activarVendedor(id, activo); } catch (e) { G.msg = mensaje(e); render(); return; }
    G.msg = ''; toast(activo ? 'Vendedor activado' : 'Vendedor pausado: ya no puede cotizar');
    await cargarAgencias(); return;
  }
  if (act === 'ag-copiar-acceso') {
    const n = G.nueva; if (!n) return;
    // Sin el enlace: la persona se lo manda a la agencia con el QR (pedido del 19/11/2026).
    copiar(`Cotizador de créditos prendarios · Mutual Bell\nUsuario: ${n.email}\nContraseña provisoria: ${n.clave}\nLa primera vez que entres, el cotizador te va a pedir que elijas tu propia contraseña.`);
    return;
  }
  if (act === 'ag-listo') { G.nueva = null; render(); return; }
  if (act === 'ag-alta') {
    const al = G.alta, email = String(al.email || '').trim(), nombre = String(al.nombre || '').trim();
    if (!email || !nombre) { G.msg = 'Completá el nombre y el email.'; render(); return; }
    try { await altaAgencia(email, nombre, String(al.notas || '').trim()); } catch (e) { G.msg = mensaje(e); render(); return; }
    G.alta = {}; G.msg = ''; toast('Agencia habilitada');
    await cargarAgencias();
  }
}



// ───────────────────────── Prenda directa ─────────────────────────
const directa = controlDirecta({
  dir: () => S.ag.dir, render: () => render(), ajustes: () => S.ag.datos?.ajustes || {},
  api: { leer: leerDocumentosSueltos, consultarBCRA, aprobar: aprobarMostrador, subir: subirDocMostrador, mensaje },
  ajusteImpresora: () => { try { const a = JSON.parse(localStorage.getItem(AJUSTE_PRENDA) || '{}'); return { dx: mm(a.dx), dy: mm(a.dy) }; } catch { return { dx: 0, dy: 0 }; } },
  entregar, limpiar: () => { S.ag.dir = nuevaDirecta(); render(); window.scrollTo({ top: 0 }); },
  guardado: () => cargarAgencias(),
});
// Los recuadros de «Prenda directa» y los del título y el DNI al generar la PRENDA o los CONTRATOS.
const canastaDirecta = (e) => e.target.closest?.('[data-dircanasta], [data-gencanasta]');
document.addEventListener('dragover', (e) => { const c = canastaDirecta(e); if (c) { e.preventDefault(); c.classList.add('encima'); } });
document.addEventListener('dragleave', (e) => { canastaDirecta(e)?.classList.remove('encima'); });
document.addEventListener('drop', (e) => {
  const c = canastaDirecta(e);
  if (!c) return;
  e.preventDefault(); c.classList.remove('encima');
  if (!e.dataTransfer?.files?.length) return;
  if (c.dataset.gencanasta) agregarPropios(c.dataset.gencanasta, [...e.dataTransfer.files]);
  else directa.agregar(c.dataset.dircanasta, [...e.dataTransfer.files]);
});
// Soltar un archivo fuera de un recuadro no tiene que abrirlo en la pantalla y perder lo cargado.
for (const ev of ['dragover', 'drop']) window.addEventListener(ev, (e) => { if ((S.ag.tab === 'directo' || S.ag.gen) && e.dataTransfer?.types?.includes('Files') && !canastaDirecta(e)) e.preventDefault(); });
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset?.dirfile && t.files?.length) { const xs = [...t.files]; t.value = ''; directa.agregar(t.dataset.dirfile, xs); }
  if (t.dataset?.genfile && t.files?.length) { const xs = [...t.files]; t.value = ''; agregarPropios(t.dataset.genfile, xs); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset?.logofile && t.files?.length) { const x = t.files[0]; t.value = ''; elegirLogo(t.dataset.logofile, x); }
});
document.addEventListener('toggle', (e) => { if (e.target.matches?.('details[data-dirgastos]')) S.ag.dir.gastosAbierto = e.target.open; }, true);

// ───────────────────────── Vehículos (precio InfoAuto) ─────────────────────────
const vehiculos = controlVehiculos({
  veh: () => S.ag.veh, render: () => render(), ajustes: () => S.ag.datos?.ajustes,
  limpiar: () => { S.ag.veh = nuevoVehiculos(); render(); window.scrollTo({ top: 0 }); },
  api: { una: consultarInfoAuto, todo: consultarInfoAutoTodo, mensaje },
});

// ───────────────────────── Cotización rápida ─────────────────────────
function accionRapida(act) {
  const R = S.ag.rap, a = S.ag.datos?.ajustes || {};
  if (act === 'mr-calcular') {
    const r = calcularRapida(R, a);
    R.res = r.res || null; R.error = r.error || ''; render();
    $('#mrResultado')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (R.res && act === 'mr-copiar') copiar(textoRapida(R.res, a));
  else if (R.res && act === 'mr-imprimir') imprimir();
  else if (R.res && act === 'mr-whatsapp') window.open(`https://wa.me/?text=${encodeURIComponent(textoRapida(R.res, a))}`, '_blank', 'noopener');
}

// ───────────────────────── Eventos ─────────────────────────
async function unaVez(boton, tarea) {
  if (boton.disabled) return;
  boton.disabled = true;
  try { await tarea(boton); } finally { if (boton.isConnected) boton.disabled = false; }
}

// Las columnas de Estadísticas son dibujos (SVG): con el teclado se activan igual que un botón.
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('g[data-a]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, b = f.querySelector('button[type="submit"]');
  if (f.id === 'fIngreso') {
    await unaVez(b, async () => {
      try { mostrar(await entrar($('#i_email').value, $('#i_clave').value)); } catch (err) { errorIngreso(mensaje(err, 'no se pudo ingresar')); }
    });
  } else if (f.id === 'fVehiculoPanel') {
    await vehiculos.buscar();
  } else if (f.id === 'fClave') {
    const a = $('#n_clave').value, r = $('#n_clave2').value;
    if (a.length < CLAVE_MIN) { errorIngreso(`La contraseña tiene que tener al menos ${CLAVE_MIN} caracteres.`); return; }
    if (a !== r) { errorIngreso('Las dos contraseñas no coinciden.'); return; }
    await unaVez(b, async () => { try { mostrar(await cambiarClave(a)); } catch (err) { errorIngreso(mensaje(err)); } });
  }
});

document.addEventListener('click', async (e) => {
  const ing = e.target.closest('[data-ing]');
  if (ing) {
    if (ing.dataset.ing === 'salir') { olvidarCargados(); await salir(); mostrar('ingreso'); }
    else { try { mostrar(await reconectar()); } catch (err) { S.falla = mensaje(err, 'no se pudo abrir'); mostrar('error'); } }
    return;
  }
  if (e.target.closest('#btnSalir')) { olvidarCargados(); await salir(); mostrar('ingreso'); return; }
  const a = e.target.closest('[data-a]');
  const act = a?.dataset.a || '';
  if (act.startsWith('ag-')) await unaVez(a, (b) => accionAgencias(act, b));
  else if (act.startsWith('mr-')) accionRapida(act);
  else if (act.startsWith('vh-')) await vehiculos.accion(act, a);
  else if (act.startsWith('dr-')) await directa.accion(act, a);
});

function escrito(el) {
  const k = el.dataset?.k;
  if (!k?.startsWith('ag.')) return null;
  poner(k, el.type === 'checkbox' ? el.checked : el.value);
  return k;
}
document.addEventListener('input', (e) => {
  const k = escrito(e.target);
  // Los dos buscadores de las listas filtran mientras se escribe (el foco y el cursor se conservan al redibujar).
  if (k === 'ag.veh.fm' || k === 'ag.veh.fv') render();
  if (k?.startsWith('ag.gen.p.vehiculo.') && S.ag.gen) guardarVehiculo(S.ag.gen);
  // Un banco escrito a mano ya no es «el del CBU».
  if (k === 'ag.gen.p.deposito.banco' && S.ag.gen) { S.ag.gen.bancoPuesto = false; const C = cargados.get(S.ag.gen.id); if (C) C.bancoPuesto = false; }
  if (k?.startsWith('ag.gen.')) { const f = $('#genFaltan'); if (f && S.ag.gen) f.innerHTML = htmlFaltanGen(S.ag.gen); }
});
document.addEventListener('change', (e) => {
  const k = escrito(e.target);
  if (!k) return;
  if (k === 'ag.dir.c.dom_localidad' || k === 'ag.dir.c.dom_provincia') directa.completar();
  // Se redibuja un instante después: si el toque que sacó el foco del campo cayó en un botón, ese botón recibe el clic.
  if (e.target.dataset.re) setTimeout(render, e.target.tagName === 'SELECT' ? 0 : 150);
});
document.addEventListener('toggle', (e) => { if (e.target.matches?.('details[data-est]')) S.ag.est.abierto = e.target.open; }, true);

alCambiar((que, detalle) => {
  if (que === 'sesion') { if (detalle !== S.pantalla) mostrar(detalle); }
});

// Avisos al celular propios del panel: tocar uno abre los chats o la bandeja de solicitudes, según de qué avisa.
const abrirChats = () => { S.ag.tab = 'chats'; S.ag.chat.hilo = null; render(); cargarAgencias(); };
const abrirBandeja = () => { Object.assign(S.ag, { tab: 'solicitudes', carpeta: 'entrada', abierta: '', gen: null }); render(); window.scrollTo({ top: 0 }); cargarAgencias(); };
function seguirEnlace() {
  const h = location.hash.slice(1), ver = h.startsWith('ver-') ? h.slice(4) : '';
  if ((h !== 'chats' && !esSolapa(ver)) || S.pantalla !== 'listo') return;
  history.replaceState(null, '', location.pathname + location.search);
  if (h === 'chats' || ver === 'chats') { abrirChats(); return; }
  S.ag.tab = ver;
  if (ver === 'solicitudes') { abrirBandeja(); return; }
  render();
  if (S.ag.tab === 'estadisticas' && S.ag.datos) cargarEstadisticas();
}
window.addEventListener('hashchange', seguirEnlace);
// Al volver de los ajustes del teléfono, el permiso pudo haber cambiado.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.pantalla === 'listo' && S.ag.tab === 'chats') revisarAvisos(); });
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* el panel funciona igual sin él */ });
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (S.pantalla !== 'listo') return;
    if (e.data?.abrir === 'chats') abrirChats(); else if (e.data?.abrir === 'solicitudes') abrirBandeja();
  });
}

// Con una conversación abierta, se mira cada 10 s si la agencia contestó (sin pisar lo que se está escribiendo).
setInterval(async () => {
  const C = S.ag.chat;
  if (document.visibilityState !== 'visible' || S.pantalla !== 'listo' || S.ag.tab !== 'chats' || !C.hilo || C.enviando) return;
  const antes = C.mensajes.length ? C.mensajes[C.mensajes.length - 1].id : 0;
  await cargarChats(true);
  if ((C.mensajes.length ? C.mensajes[C.mensajes.length - 1].id : 0) !== antes) { render(); const m = $('#agMsgs'); if (m) m.scrollTop = m.scrollHeight; }
}, 10_000);

/** Repinta solo los logos de «agencias conectadas» y los puntos de «Nueva conversación», sin tocar lo que se esté escribiendo. */
function pintarConectadas() {
  const el = document.getElementById('agConx');
  if (el) {
    const G = S.ag, conFoco = el.contains(document.activeElement) ? document.activeElement.dataset.id : '';
    el.outerHTML = htmlConectadas(G.conx, G.logos, G.tab === 'agencias' && G.datos ? { agencias: G.datos.agencias, elegida: G.agElegida } : null);
    if (conFoco) document.querySelector(`.ag-conx-boton[data-id="${CSS.escape(conFoco)}"]`)?.focus({ preventScroll: true });
  }
  document.querySelectorAll('.ag-dest').forEach((b) => {
    const punto = b.querySelector('.ag-punto');
    if (!punto) return;
    const si = S.ag.conx.filas.some((f) => f.vendedor_id === b.dataset.id && f.conectado), texto = si ? 'Conectada ahora' : 'No está conectada';
    punto.className = `ag-punto ${si ? 'verde' : 'roja'}`;
    punto.title = texto; punto.setAttribute('aria-label', texto);
  });
}

/** Lee quiénes tienen el cotizador abierto. Si el cartel ya está en pantalla lo repinta en el lugar; si no estaba, dibuja. */
async function cargarConectadas() {
  if (S.pantalla !== 'listo') return;
  const f = await leerConectadas();
  if (f === null || S.pantalla !== 'listo') return; // sin la función o sin red: queda lo último que se vio
  const antes = !!S.ag.conx.filas;
  S.ag.conx.filas = f;
  // La primera vez hay que dibujar la pantalla: todavía no están ni los logos ni sus puntos.
  if (!antes) render();
  else pintarConectadas();
}

setInterval(() => { if (document.visibilityState === 'visible') contarPendientes(); }, 60_000);
setInterval(() => { if (document.visibilityState === 'visible') cargarConectadas(); }, 30_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { contarPendientes(); cargarConectadas(); } });

(async () => {
  try { mostrar(await iniciar()); seguirEnlace(); } catch (e) { console.error(e); S.falla = mensaje(e, 'no se pudo abrir'); mostrar('error'); }
})();

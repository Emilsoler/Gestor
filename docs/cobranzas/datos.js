// Todo lo que habla con la base (Supabase): sesión, lectura, escritura y sincronización.
// La interfaz (app.js) no toca la red: usa lo que exporta este archivo.
//
// Es la misma base y el mismo login que el gestor de juicios (../datos.js): la sesión se guarda
// con la misma clave, así que quien ingresó en una de las dos apps ya está adentro de la otra.
//
// Cómo se mantiene al día lo que se ve:
//   1. Tiempo real: la base avisa cada cambio (por ejemplo, cuando actualiza Claude) y se vuelve a leer.
//   2. Respaldo: si el tiempo real no está, se relee cada 30 s mientras la app está a la vista.
//   3. Sin conexión: se muestra la última copia guardada en el dispositivo, solo para consultar.
//
// Cada fila tiene un número de revisión (`rev`) que la base sube en cada cambio. Al guardar se
// manda la revisión que uno tenía: si ya no coincide, alguien más la cambió y no se pisa.

const cfg = window.GESTOR_CONFIG || {};

/** La app no se usa dentro de un marco: otra página podría montarla ahí para inducir clics. */
export const enMarco = window.top !== window.self;

export const configurado =
  /^https?:\/\/\S+$/.test(cfg.url || '') && !!cfg.key && !/TU-PROYECTO|TU-CLAVE/.test(`${cfg.url}${cfg.key}`);

export const sb = configurado && !enMarco
  ? window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'gestor.sesion' },
    })
  : null;

const SONDEO_RAPIDO = cfg.sondeoMs || 30_000; // sin tiempo real
const SONDEO_LENTO = 5 * 60_000; // con tiempo real, por si se perdió algún aviso
const CACHE = 'cb.cache';
const CHAT = 'cb.chat'; // la conversación con Claude, en este dispositivo
// El panel máster del cotizador usa este archivo para la sesión y la red, pero no lee las tablas de Cobranzas ni guarda
// copia en el dispositivo; el permiso se pregunta con panel_acceso, que también reconoce las cuentas «solo panel».
let PANEL = false;
export function modoPanel() { PANEL = true; }
const rpcAcceso = () => (PANEL ? 'panel_acceso' : 'mi_acceso');
const FORMA = 2; // sube cuando cambia la forma de lo que se guarda en el dispositivo
const TABLAS = ['deudores', 'modelos_mensaje', 'ajustes_cobranzas', 'consultas_bcra', 'consultas_cheques', 'casos_refi', 'descuentos_cheques'];
// Las consultas al BCRA se leen sin `resultado` (lo que respondió el BCRA, que puede ser largo): el
// detalle se pide al abrir una. Las de cheques son cortas y vienen enteras.
const COLUMNAS = { consultas_bcra: 'id,cuit,denominacion,momento,consultado_por,periodo,semaforo,peor_situacion,entidades,deuda_total,cheques,cheques_impagos,motivos,rev' };
// Tablas que la base puede no tener todavía (migración sin aplicar): el resto de la app sigue andando, y
// esta marca de D dice si está.
const OPCIONALES = new Map([['consultas_bcra', 'creditos'], ['consultas_cheques', 'denunciados'], ['casos_refi', 'casos'], ['descuentos_cheques', 'descuentos']]);
const faltaTabla = (e) => e?.code === 'PGRST205' || e?.code === '42P01' || e?.status === 404;
const DETALLES = new Map(); // id de consulta → resultado

export const AJUSTES_BASE = { id: 1, tasa: 5, contado_pct: 80, oferta_dias: 7, gracia: 5, caducidad: 2, acreedor: 'Asociación Mutual Bell', firma: '' };

/** Estado compartido con la interfaz. Se lee libremente; solo este archivo lo modifica. */
export const D = {
  usuario: null, // { id, email }
  acceso: null, // { autorizado, clave_temporal, nombre, email }
  deudores: [],
  modelos_mensaje: [],
  ajustes_cobranzas: [],
  consultas_bcra: [], // sin `resultado` (ver detalleConsulta)
  consultas_cheques: [],
  casos_refi: [], // casos guardados de Estado de Deuda y Refinanciación
  descuentos_cheques: [], // operaciones de descuento de cheques, con sus cheques
  creditos: true, // la base tiene la tabla de consultas al BCRA
  denunciados: true, // la base tiene la de consultas de cheques denunciados
  casos: true, // la base tiene la de casos guardados de refinanciación
  descuentos: true, // la base tiene la de descuento de cheques (migración 0035)
  cargado: false, // hay algo para mostrar (de la base o de la copia local)
  leido: null, // Date de la última lectura buena
  deCache: false, // lo que se ve es la copia del dispositivo
  enLinea: true, // la última operación de red anduvo
  enVivo: false, // canal de tiempo real conectado
};
export const ajustes = () => ({ ...AJUSTES_BASE, ...(D.ajustes_cobranzas[0] || {}) });

const oyentes = new Set();
/** fn(que, detalle): que = 'datos' | 'estado' | 'sesion' (detalle = pantalla a mostrar). */
export const alCambiar = (fn) => oyentes.add(fn);
const avisar = (que, detalle) => oyentes.forEach((fn) => { try { fn(que, detalle); } catch (e) { console.error(e); } });

// ───────────────────────── Errores ─────────────────────────

const pareceRed = (e) =>
  !!e && (e.name === 'TypeError' || e.name === 'AuthRetryableFetchError' ||
    /failed to fetch|networkerror|load failed|fetch failed|network request failed/i.test(String(e.message || e)));

function marcar(e, status) {
  if (!(e instanceof Error)) e = Object.assign(new Error(e?.message || 'Error'), e);
  if (status !== undefined && e.status === undefined) e.status = status;
  e.sinRed = pareceRed(e) || e.status === 0 || (e.status >= 500 && e.status < 600);
  e.sinSesion = !e.sinRed && (e.status === 401 || e.code === 'PGRST301' || /jwt/i.test(e.message || ''));
  e.sinAcceso = e.code === '42501' && /cuenta no autorizada/.test(e.message || ''); // la puerta de la API (gestor_puerta)
  if (e.sinRed) ponerEnLinea(false);
  return e;
}

async function pedir(consulta) {
  let r;
  try { r = await consulta; } catch (e) { throw marcar(e); }
  if (r.error) throw marcar(r.error, r.status);
  ponerEnLinea(true);
  return r.data;
}

/** Texto para mostrarle a la persona. `siSinRed` dice qué no se pudo hacer por falta de conexión. */
export function mensaje(e, siSinRed = 'no se guardó') {
  if (!e) return 'No se pudo completar la operación';
  if (e.sinRed) return `Sin conexión: ${siSinRed}`;
  if (e.sinSesion) return 'La sesión venció: volvé a ingresar';
  switch (e.code) {
    case '23505': return 'Ya existe un registro con esa clave';
    case '23514': return 'Hay un dato con formato inválido';
    case '42501': return e.sinAcceso ? 'Esta cuenta no está autorizada para usar la app' : 'Tu cuenta no tiene permiso para hacer esto';
    case 'invalid_credentials': return 'Email o contraseña incorrectos';
    case 'email_not_confirmed': return 'La cuenta todavía no está activada';
    case 'same_password': return 'La contraseña nueva tiene que ser distinta de la actual';
    case 'weak_password': return 'Esa contraseña es demasiado fácil de adivinar: probá con otra';
    case 'over_request_rate_limit': return 'Demasiados intentos seguidos. Esperá un momento y probá de nuevo';
    case 'user_banned': return 'Esta cuenta está bloqueada';
  }
  if (e.status === 429) return 'Demasiados intentos seguidos. Esperá un momento y probá de nuevo';
  return e.message || 'No se pudo completar la operación';
}

function ponerEnLinea(v) {
  if (D.enLinea === v) return;
  D.enLinea = v;
  avisar('estado');
}

// ───────────────────────── Forma de los datos ─────────────────────────

const lista = (x) => (Array.isArray(x) ? x : []);
const DE = {
  deudores: (f) => ({
    ...f, tasa: +f.tasa || 0, hon_pct: +f.hon_pct || 0, vence: f.vence || '',
    telefonos: lista(f.telefonos), operaciones: lista(f.operaciones), cuotas: lista(f.cuotas), gastos: lista(f.gastos),
    pagos: lista(f.pagos), planes: lista(f.planes), gestiones: lista(f.gestiones),
  }),
  modelos_mensaje: (f) => ({ ...f }),
  ajustes_cobranzas: (f) => ({ ...f, tasa: +f.tasa, contado_pct: +f.contado_pct }),
  consultas_bcra: ({ resultado, ...f }) => ({ ...f, deuda_total: +f.deuda_total || 0, motivos: lista(f.motivos) }),
  casos_refi: (f) => ({ ...f, nombre: String(f.nombre ?? ''), deudor: f.deudor || '', archivado: f.archivado || '', datos: f.datos && typeof f.datos === 'object' && !Array.isArray(f.datos) ? f.datos : {} }),
  descuentos_cheques: (f) => ({ ...f, cliente: String(f.cliente ?? ''), cuit: f.cuit || '', socio: f.socio || '', notas: f.notas || '', tasa: +f.tasa || 0, comision: +f.comision || 0,
    sellado: +f.sellado || 0, iibb: +f.iibb || 0, imp_cheque: +f.imp_cheque || 0, cuota_social: +f.cuota_social || 0, calculo: +f.calculo === 2 ? 2 : 1, gastos: +f.gastos || 0, dias_extra: +f.dias_extra || 0, cheques: lista(f.cheques).filter((c) => c && typeof c === 'object') }),
  consultas_cheques: (f) => ({ ...f, numero: String(f.numero ?? ''), resultado: f.resultado && typeof f.resultado === 'object' ? f.resultado : {} }),
};
export const ESTADOS = ['En gestión', 'En juicio', 'Cancelado', 'Incobrable', 'Archivado'];
const CAMPOS_DEUDOR = ['nombre', 'trato', 'dni', 'socio', 'domicilio', 'email', 'telefonos', 'acreedor', 'estado', 'expte', 'tasa', 'hon_pct',
  'operaciones', 'cuotas', 'gastos', 'pagos', 'planes', 'gestiones', 'proxima', 'vence', 'notas'];
function deudorAFila(d) {
  const f = {};
  for (const k of CAMPOS_DEUDOR) if (k in d) f[k] = d[k];
  if ('vence' in f) f.vence = f.vence || null;
  for (const k of ['tasa', 'hon_pct']) if (k in f) f[k] = +f[k] || 0;
  return f;
}

const ORDEN = {
  deudores: (a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es') || a.id.localeCompare(b.id),
  modelos_mensaje: (a, b) => (a.orden - b.orden) || (a.titulo || '').localeCompare(b.titulo || '', 'es'),
  ajustes_cobranzas: (a, b) => a.id - b.id,
  consultas_bcra: (a, b) => String(b.momento).localeCompare(String(a.momento)) || a.id.localeCompare(b.id), // la más nueva primero
  consultas_cheques: (a, b) => String(b.momento).localeCompare(String(a.momento)) || a.id.localeCompare(b.id),
  casos_refi: (a, b) => String(b.actualizado).localeCompare(String(a.actualizado)) || a.id.localeCompare(b.id), // el último tocado primero
  descuentos_cheques: (a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.creado).localeCompare(String(a.creado)) || a.id.localeCompare(b.id), // la más nueva primero
};
const firma = (filas) => JSON.stringify([...filas].sort((a, b) => String(a.id).localeCompare(String(b.id))));

function ponerLocal(t, fila) {
  D[t] = [...D[t].filter((x) => x.id !== fila.id), fila].sort(ORDEN[t]);
  guardarCache();
  avisar('datos');
  return fila;
}
function quitarLocal(t, id) {
  D[t] = D[t].filter((x) => x.id !== id);
  guardarCache();
  avisar('datos');
}

// ───────────────────────── Copia en el dispositivo ─────────────────────────

function guardarCache() {
  if (PANEL || !D.usuario || !D.cargado) return;
  try {
    localStorage.setItem(CACHE, JSON.stringify({
      forma: FORMA, uid: D.usuario.id, email: D.usuario.email, ts: (D.leido || new Date()).getTime(),
      deudores: D.deudores, modelos_mensaje: D.modelos_mensaje, ajustes_cobranzas: D.ajustes_cobranzas, consultas_bcra: D.consultas_bcra,
      consultas_cheques: D.consultas_cheques, casos_refi: D.casos_refi, descuentos_cheques: D.descuentos_cheques,
    }));
  } catch { /* sin espacio o modo privado: la app sigue andando sin copia local */ }
}
function leerCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) || 'null');
    return c && c.uid && c.forma === FORMA && Array.isArray(c.deudores) ? c : null;
  } catch { return null; }
}
function borrarCache() { try { localStorage.removeItem(CACHE); localStorage.removeItem(CHAT); } catch { /* nada */ } }
function usarCache(c) {
  for (const t of TABLAS) D[t] = lista(c[t]).map(DE[t]).sort(ORDEN[t]);
  D.cargado = true; D.deCache = true; D.leido = new Date(c.ts);
}
function vaciar() {
  D.usuario = null; D.acceso = null;
  for (const t of TABLAS) D[t] = [];
  D.cargado = false; D.leido = null; D.deCache = false; D.enVivo = false;
  DETALLES.clear();
}

// ───────────────────────── Lectura ─────────────────────────

async function leerTabla(t) {
  const filas = [];
  for (let desde = 0; ; desde += 1000) { // la API entrega de a 1000 filas como máximo
    const tramo = await pedir(sb.from(t).select(COLUMNAS[t] || '*').order('id').range(desde, desde + 999));
    filas.push(...tramo);
    if (tramo.length < 1000) break;
  }
  return filas.map(DE[t]);
}
/** Lee una tabla; si es opcional y la base todavía no la tiene, devuelve null en vez de fallar. */
async function leerSiHay(t) {
  try {
    const filas = await leerTabla(t);
    if (OPCIONALES.has(t)) D[OPCIONALES.get(t)] = true;
    return filas;
  } catch (e) {
    if (!OPCIONALES.has(t) || e.sinRed || e.sinSesion || e.sinAcceso || !faltaTabla(e)) throw e;
    D[OPCIONALES.get(t)] = false;
    return null;
  }
}

async function recargar(pedidas = TABLAS) {
  const tablas = PANEL ? [] : pedidas;
  const [acceso, ...listas] = await Promise.all([pedir(sb.rpc(rpcAcceso())), ...tablas.map(leerSiHay)]);
  D.acceso = acceso;
  if (!acceso.autorizado) return false;
  let cambio = D.deCache || !D.cargado;
  tablas.forEach((t, i) => {
    if (listas[i] && firma(D[t]) !== firma(listas[i])) { D[t] = listas[i].sort(ORDEN[t]); cambio = true; }
  });
  D.cargado = true; D.deCache = false; D.leido = new Date();
  guardarCache();
  return cambio;
}

// ───────────────────────── Sincronización ─────────────────────────

let canal = null, reloj = null, enCurso = null, pendiente = null, ultimoIntento = 0, antirrebote = null;

/** Vuelve a leer de la base. Nunca lanza: si no hay red, queda marcado en D.enLinea. */
export function sincronizar(tablas) {
  if (!sb || !D.usuario) return Promise.resolve();
  if (enCurso) {
    pendiente = !tablas || pendiente === TABLAS ? TABLAS : [...new Set([...(pendiente || []), ...tablas])];
    return enCurso;
  }
  ultimoIntento = Date.now();
  enCurso = (async () => {
    try {
      if (!D.acceso || !D.acceso.autorizado || D.acceso.clave_temporal) {
        avisar('sesion', await trasIngreso());
        return;
      }
      const cambio = await recargar(tablas);
      if (!D.acceso.autorizado) { sinAcceso(); avisar('sesion', 'sin-acceso'); return; }
      avisar(cambio ? 'datos' : 'estado');
    } catch (e) {
      marcar(e);
      if (e.sinAcceso) { sinAcceso(); avisar('sesion', 'sin-acceso'); }
      else if (e.sinSesion) { await cerrarLocal(); avisar('sesion', 'ingreso'); }
      else if (!e.sinRed) console.error('sincronizar:', e);
    } finally {
      enCurso = null;
      if (pendiente) { const t = pendiente; pendiente = null; sincronizar(t); }
    }
  })();
  return enCurso;
}

const avisadas = new Set();
function pedirSinc(t) {
  avisadas.add(t);
  clearTimeout(antirrebote);
  antirrebote = setTimeout(() => { const ts = [...avisadas]; avisadas.clear(); sincronizar(ts); }, 250);
}

function conectar() {
  if (!canal && !PANEL) {
    try {
      canal = sb.channel('cobranzas');
      // Una tabla que la base todavía no tiene haría fallar el canal entero: se escucha solo si está.
      for (const t of TABLAS) if (!OPCIONALES.has(t) || D[OPCIONALES.get(t)]) canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => pedirSinc(t));
      canal.subscribe((estado) => {
        const vivo = estado === 'SUBSCRIBED';
        if (vivo === D.enVivo) return;
        D.enVivo = vivo;
        avisar('estado');
        if (vivo) sincronizar();
      });
    } catch (e) { console.error('tiempo real:', e); canal = null; }
  }
  if (!reloj) reloj = setInterval(latido, 5000);
}
function cortar() {
  if (canal) { try { sb.removeChannel(canal); } catch { /* nada */ } canal = null; }
  D.enVivo = false;
}
const seActualizaSola = () => !!D.usuario && (!D.acceso || (D.acceso.autorizado && !D.acceso.clave_temporal));
function latido() {
  if (!seActualizaSola() || document.visibilityState !== 'visible') return;
  if (Date.now() - ultimoIntento >= (D.enVivo ? SONDEO_LENTO : SONDEO_RAPIDO)) sincronizar();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && seActualizaSola() && Date.now() - ultimoIntento > 10_000) sincronizar();
});
window.addEventListener('online', () => { if (seActualizaSola()) sincronizar(); });
window.addEventListener('offline', () => ponerEnLinea(false));

// ───────────────────────── Sesión ─────────────────────────

const haySesionGuardada = () => { try { return !!localStorage.getItem('gestor.sesion'); } catch { return false; } };

/** Devuelve la pantalla que corresponde: 'ingreso' | 'sin-acceso' | 'clave-temporal' | 'sin-red' | 'listo'. */
async function trasIngreso() {
  let sesion = null, fallo = null;
  try { const r = await sb.auth.getSession(); sesion = r.data.session; fallo = r.error; } catch (e) { fallo = e; }

  const copia = leerCache();
  if (!sesion) {
    if (haySesionGuardada() && (pareceRed(fallo) || !navigator.onLine)) {
      ponerEnLinea(false);
      if (!PANEL && copia && !D.cargado) { D.usuario = { id: copia.uid, email: copia.email }; usarCache(copia); }
      if (!reloj) reloj = setInterval(latido, 5000);
      return D.cargado ? 'listo' : 'sin-red';
    }
    await cerrarLocal();
    return 'ingreso';
  }

  D.usuario = { id: sesion.user.id, email: sesion.user.email };
  if (copia && copia.uid !== D.usuario.id) borrarCache();
  else if (!PANEL && copia && !D.cargado) usarCache(copia);
  if (!reloj) reloj = setInterval(latido, 5000);

  try {
    D.acceso = await pedir(sb.rpc(rpcAcceso()));
    if (!D.acceso.autorizado) { sinAcceso(); return 'sin-acceso'; }
    if (D.acceso.clave_temporal) return 'clave-temporal';
    await recargar();
  } catch (e) {
    if (e.sinAcceso) { sinAcceso(); return 'sin-acceso'; }
    if (e.sinSesion) { await cerrarLocal(); return 'ingreso'; }
    if (!e.sinRed) throw e;
    return D.cargado ? 'listo' : 'sin-red';
  }
  conectar();
  return 'listo';
}

function sinAcceso() {
  cortar(); borrarCache();
  D.acceso = { autorizado: false };
  for (const t of TABLAS) D[t] = [];
  D.cargado = false; D.leido = null; D.deCache = false;
  DETALLES.clear();
}

async function cerrarLocal() {
  cortar();
  clearInterval(reloj); reloj = null;
  try { await sb.auth.signOut({ scope: 'local' }); } catch { /* sin red: igual se borra del dispositivo */ }
  borrarCache();
  vaciar();
}

export async function iniciar() {
  if (enMarco) return 'en-marco';
  if (!configurado) return 'sin-configurar';
  sb.auth.onAuthStateChange((evento, sesion) => setTimeout(() => alEventoDeSesion(evento, sesion), 0));
  return trasIngreso();
}

export async function reconectar() {
  if (enMarco) return 'en-marco';
  if (!configurado) return 'sin-configurar';
  if (enCurso) await enCurso;
  return trasIngreso();
}

async function alEventoDeSesion(evento, sesion) {
  if (evento === 'SIGNED_OUT') {
    if (!D.usuario) return;
    cortar(); clearInterval(reloj); reloj = null; borrarCache(); vaciar();
    avisar('sesion', 'ingreso');
  } else if ((evento === 'SIGNED_IN' || evento === 'TOKEN_REFRESHED') && sesion) {
    if (!D.usuario) avisar('sesion', await trasIngreso());
    else if (!D.acceso) sincronizar();
  }
}

export async function entrar(email, clave) {
  let r;
  try { r = await sb.auth.signInWithPassword({ email: email.trim(), password: clave }); } catch (e) { throw marcar(e); }
  if (r.error) throw marcar(r.error);
  ponerEnLinea(true);
  return trasIngreso();
}

export async function salir() { await cerrarLocal(); }

export async function cambiarClave(nueva) {
  let r;
  try { r = await sb.auth.updateUser({ password: nueva }); } catch (e) { throw marcar(e); }
  if (r.error) throw marcar(r.error);
  const eraTemporal = !!D.acceso?.clave_temporal;
  await pedir(sb.rpc('clave_definida'));
  D.acceso = { ...D.acceso, clave_temporal: false };
  return eraTemporal ? trasIngreso() : 'listo';
}

// ───────────────────────── Escritura ─────────────────────────
// Las que modifican algo existente devuelven { fila } o { conflicto: true, actual }.

async function modificar(t, id, rev, campos) {
  let q = sb.from(t).update(campos).eq('id', id);
  if (rev != null) q = q.eq('rev', rev);
  const filas = await pedir(q.select());
  if (filas.length) return { fila: ponerLocal(t, DE[t](filas[0])) };
  const actual = await pedir(sb.from(t).select('*').eq('id', id).maybeSingle());
  if (actual) ponerLocal(t, DE[t](actual)); else quitarLocal(t, id);
  return { conflicto: true, actual: actual ? DE[t](actual) : null };
}
async function agregar(t, fila) {
  return ponerLocal(t, DE[t](await pedir(sb.from(t).insert(fila).select().single())));
}
async function eliminar(t, id) {
  await pedir(sb.from(t).delete().eq('id', id));
  quitarLocal(t, id);
}

export const crearDeudor = (d) => agregar('deudores', deudorAFila(d));
export const borrarDeudor = (id) => eliminar('deudores', id);

/**
 * Cambia un deudor aplicando `mutar` (que recibe una copia y la modifica) sobre la última versión.
 * Si mientras tanto otro lo cambió (Claude, otro dispositivo), se vuelve a aplicar sobre la versión
 * nueva: agregar un pago o una gestión nunca pisa lo que hizo el otro.
 * `mutar` puede devolver false para no guardar nada.
 */
export async function cambiarDeudor(id, mutar) {
  let actual = D.deudores.find((x) => x.id === id);
  for (let intento = 0; intento < 3; intento++) {
    if (!actual) throw Object.assign(new Error('Este deudor fue eliminado desde otro lugar'), { code: 'no-existe' });
    const copia = structuredClone(actual);
    if (mutar(copia) === false) return { fila: actual, sinCambios: true };
    const r = await modificar('deudores', id, actual.rev, deudorAFila(copia));
    if (r.fila) return r;
    actual = r.actual;
  }
  throw new Error('El deudor cambió varias veces seguidas desde otro lugar. Probá de nuevo.');
}

export const crearModelo = (m) => agregar('modelos_mensaje', m);
export const guardarModelo = (id, rev, campos) => modificar('modelos_mensaje', id, rev, campos);
export const borrarModelo = (id) => eliminar('modelos_mensaje', id);
export const guardarAjustes = (rev, campos) => modificar('ajustes_cobranzas', 1, rev, campos);

// ───────────────────────── Aprobación de créditos ─────────────────────────
// Las consultas las hace la función `bcra` de Supabase (supabase/functions/bcra): pregunta al BCRA (por
// CUIT o por cheque), arma el semáforo y guarda la constancia. Acá solo se le pasa qué consultar y se
// muestra lo que devuelve.

/** Un pedido a la función `bcra`. Los errores salen con el mensaje en palabras que manda la función. */
async function invocarBCRA(cuerpo, fn = 'bcra') {
  const quien = fn === 'bcra' ? 'al BCRA' : fn === 'agencias' ? 'al cotizador de agencias' : fn === 'mostrador' ? 'al guardado de documentos' : fn === 'leer-documentos' ? 'a la lectura de documentos' : 'a InfoAuto';
  if (!sb) throw Object.assign(new Error('La app no está conectada a su base de datos'), { codigo: 'sin_configurar' });
  let r;
  try { r = await sb.functions.invoke(fn, { body: cuerpo }); } catch (e) { throw marcar(e); }
  if (r.error) {
    let detalle = null;
    try { detalle = await r.error.context?.json(); } catch { /* sin cuerpo */ }
    const status = r.error.context?.status;
    const sinRed = r.error.name === 'FunctionsFetchError';
    const e = new Error(detalle?.mensaje || (sinRed ? 'Sin conexión: no se pudo consultar'
      : status === 404 ? `La consulta ${quien} todavía no está activada en la base. Avisale a Claude.`
      : `No se pudo consultar ${quien}. Probá de nuevo en un momento.`));
    e.codigo = detalle?.error || (sinRed ? 'red' : 'bcra');
    e.status = status;
    e.sinRed = sinRed;
    if (sinRed) ponerEnLinea(false);
    if (status === 401) e.sinSesion = true;
    throw e;
  }
  ponerEnLinea(true);
  return r.data;
}

// ───────────────────────── Agencias (cotizador docs/agencias/) ─────────────────────────
// Lo que la Mutual administra del cotizador para agencias: las solicitudes de aprobación de crédito, los
// parámetros, las agencias habilitadas y sus cotizaciones (tablas de las migraciones 0025 a 0029, con las
// mismas barreras que el resto). Los documentos de cada solicitud están en una carpeta privada del
// almacenamiento que solo lee la función `agencias`: acá se le piden enlaces que vencen a los 15 minutos.

/** Todo lo de la vista Agencias. Con cada solicitud, el detalle del BCRA de su consulta (por qué dio ese color). */
export async function leerAgencias() {
  if (!sb) throw Object.assign(new Error('La app no está conectada a su base de datos'), { codigo: 'sin_configurar' });
  const [ajustes, agencias, cotizaciones, solicitudes, vendedores] = await Promise.all([
    pedir(sb.from('ajustes_agencias').select('*').eq('id', 1).maybeSingle()),
    pedir(sb.from('agencias').select('*').order('nombre')),
    pedir(sb.from('cotizaciones_agencia').select('*').order('momento', { ascending: false }).limit(200)),
    // Las que la agencia todavía está cargando (subiendo archivos) no se muestran.
    pedir(sb.from('solicitudes_credito').select('*').neq('estado', 'cargando').order('momento', { ascending: false }).limit(200)),
    // Los vendedores de cada agencia (migración 0042); si la base todavía no los tiene, el panel sigue andando sin ellos.
    pedir(sb.from('agencia_vendedores').select('*').order('titular', { ascending: false }).order('nombre')).catch(() => []),
  ]);
  const ids = [...new Set(solicitudes.map((x) => x.consulta).filter(Boolean))];
  const bcra = ids.length ? await pedir(sb.from('consultas_bcra').select('id,semaforo,motivos,deuda_total,entidades,peor_situacion,periodo').in('id', ids)) : [];
  // La base guarda las ventas propias como «Mutual Bell · mostrador»; en pantalla y en los PDF va solo «Mutual Bell» (pedido del 27/11/2026).
  for (const x of solicitudes) if (x.agencia === 'Mutual Bell · mostrador') x.agencia = 'Mutual Bell';
  return { ajustes, agencias, cotizaciones, solicitudes, vendedores, bcra: new Map(bcra.map((x) => [x.id, x])) };
}

/** Quiénes tienen el cotizador abierto ahora (migración 0051): un renglón por vendedor activo, con `conectado` ya decidido por la base.
 *  Si la base todavía no tiene la función (o no hay red), devuelve null y el cartel no se muestra. */
export async function leerConectadas() {
  if (!sb) return null;
  try { const r = await sb.rpc('agencias_conectadas'); return r.error ? null : r.data || []; } catch { return null; }
}

/** Cotizaciones, solicitudes y aprobaciones de cada agencia en los últimos `dias` (null = desde siempre). Migración 0044. */
export const estadisticasAgencias = (dias) => pedir(sb.rpc('estadisticas_agencias', { p_dias: dias }));

/** Lo que necesita el «Resumen» de Estadísticas: las cotizaciones y solicitudes del período y del anterior (el doble de días), solo con las
 *  columnas que se usan. Se pide de a mil filas, que es lo que contesta la API por vez. `dias` null = desde siempre. */
export async function leerTablero(dias) {
  if (!sb) throw Object.assign(new Error('La app no está conectada a su base de datos'), { codigo: 'sin_configurar' });
  const desde = dias ? new Date(Date.now() - 2 * dias * 864e5).toISOString() : null;
  const todo = async (tabla, columnas, filtro) => {
    const filas = [];
    for (let i = 0; i < 20; i += 1) {
      let q = sb.from(tabla).select(columnas).order('momento', { ascending: false }).range(i * 1000, i * 1000 + 999);
      if (desde) q = q.gte('momento', desde);
      if (filtro) q = filtro(q);
      const r = await pedir(q);
      filas.push(...r);
      if (r.length < 1000) break;
    }
    return filas;
  };
  const [cotizaciones, solicitudes] = await Promise.all([
    todo('cotizaciones_agencia', 'momento,agencia_id'),
    todo('solicitudes_credito', 'momento,agencia_id,estado,monto', (q) => q.neq('estado', 'cargando')),
  ]);
  return { cotizaciones, solicitudes };
}

/** Cuántas solicitudes esperan respuesta (para el aviso de la solapa). 0 si no se pudo saber. */
export async function contarSolicitudes() {
  if (!sb) return 0;
  try {
    const r = await sb.from('solicitudes_credito').select('id', { count: 'exact', head: true }).in('estado', ['pendiente', 'en_analisis']);
    return r.error ? 0 : r.count || 0;
  } catch { return 0; }
}

/** La bandeja de solicitudes (migración 0069): {sin_leer: [ids], entrada, ultima}, de quien está usando el panel. null si no se pudo leer. */
export async function leerBandeja() {
  if (!sb) return null;
  try { const r = await sb.rpc('panel_bandeja'); return r.error ? null : r.data; } catch { return null; }
}
/** Marca una solicitud como leída hasta `hasta` (la novedad que se vio en pantalla) o como no leída. */
export const marcarSolicitudLeida = (id, leida, hasta = null) => pedir(sb.rpc('panel_solicitud_leida', { p_id: id, p_leida: leida, p_hasta: hasta }));

/** Le pide documentación a la agencia (con el texto vacío, quita el pedido) y manda el aviso a su celular: {avisado, enviados} o null. */
export async function pedirDocumentos(id, texto) {
  await pedir(sb.rpc('panel_pedir_documentos', { p_id: id, p_texto: texto }));
  if (!texto) return null;
  try { return await invocarBCRA({ accion: 'avisar_pedido', id }, 'agencias'); } catch { return null; }
}

export const guardarAjustesAgencias = (fila) => pedir(sb.from('ajustes_agencias').update(fila).eq('id', 1));
// Sin fecha de aviso a InfoAuto: desde el 18/11/2026 no hace falta (migración 0034).
export const altaAgencia = (email, nombre, notas) =>
  pedir(sb.rpc('alta_agencia', { p_email: email, p_nombre: nombre, p_informada: null, p_notas: notas }));
/** Crea la cuenta de la agencia con una clave provisoria al azar y la habilita; devuelve {email, clave} (la clave se ve una sola vez). */
export async function crearAgencia(nombre, email, notas) {
  return invocarBCRA({ accion: 'crear_agencia', nombre, email, notas }, 'agencias');
}
/** Los logos de las agencias: los guarda y los entrega solo la función `agencias` (la tabla no se lee por la API). */
export const logosAgencias = async () => (await invocarBCRA({ accion: 'logos' }, 'agencias'))?.logos || [];
export const guardarLogoAgencia = (agencia, logo) => invocarBCRA({ accion: 'logo_guardar', agencia, logo }, 'agencias');
export const quitarLogoAgencia = (agencia) => invocarBCRA({ accion: 'logo_quitar', agencia }, 'agencias');
/** Un vendedor nuevo para una agencia que ya existe: crea su cuenta con una clave provisoria que se ve una sola vez. */
export async function crearVendedor(agencia, nombre, email) {
  return invocarBCRA({ accion: 'crear_vendedor', agencia, nombre, email }, 'agencias');
}
export const activarVendedor = (id, activo) => pedir(sb.from('agencia_vendedores').update({ activo }).eq('id', id));
export const activarAgencia = (id, activa) => pedir(sb.from('agencias').update({ activa }).eq('id', id));
/** La Mutual solo cambia el estado y la nota; quién y cuándo resolvió lo pone la base. Después, si pasó a revisión, se aprobó
 *  o se rechazó, la función `agencias` le avisa al celular del vendedor que la mandó (migración 0063). El aviso nunca frena el
 *  cambio: devuelve {avisado, enviados, …} o null si no se pudo avisar. */
export async function resolverSolicitud(id, estado, nota) {
  await pedir(sb.from('solicitudes_credito').update({ estado, nota }).eq('id', id));
  if (!['en_analisis', 'aprobada', 'rechazada'].includes(estado)) return null;
  try { return await invocarBCRA({ accion: 'avisar_estado', id }, 'agencias'); } catch { return null; }
}
/** Los documentos de una solicitud: [{slot, nombre, tipo, tamano, url}], con enlaces que vencen a los 15 minutos. */
export async function documentosSolicitud(id) {
  return (await invocarBCRA({ accion: 'archivos', id }, 'agencias')).archivos || [];
}
/** Verifica con Claude qué documentos tiene una solicitud (DNI, servicio, recibos…) y guarda esa clasificación en la solicitud: {verificacion}. */
export const verificarDocumentos = (id) => invocarBCRA({ id, modo: 'clasificar' }, 'leer-documentos');
/** Lee con Claude el título del automotor y el DNI de una solicitud: {titulo, dni, avisos, leidos, omitidos}. No guarda nada. */
export const leerDocumentos = (id) => invocarBCRA({ id }, 'leer-documentos');
/** «Prenda directa»: la misma lectura con archivos recién adjuntados, que no se guardan. */
export const leerDocumentosSueltos = (archivos) => {
  const f = new FormData();
  for (const x of archivos) f.append('archivo', x, x.name);
  return invocarBCRA(f, 'leer-documentos');
};

/** Elimina una cotización del registro (id), varias (una lista de ids) o todas (sin id). Es solo un registro: no hay nada más que borrar. */
export const eliminarCotizaciones = (id) => {
  if (Array.isArray(id)) return id.length ? pedir(sb.from('cotizaciones_agencia').delete().in('id', id)) : Promise.resolve();
  return pedir(id ? sb.from('cotizaciones_agencia').delete().eq('id', id) : sb.from('cotizaciones_agencia').delete().gte('id', 0));
};

// ── Venta de mostrador (panel máster, migración 0057) ──
/** Una consulta al cotizador con la sesión de la Mutual: marcas, modelos, versiones, años y cotizar. */
export const cotizadorMutual = (cuerpo) => invocarBCRA(cuerpo, 'agencias');
/** Deja el crédito aprobado en Solicitudes y devuelve su id. Quién aprobó, la fecha y el color del BCRA los pone la base. */
export const aprobarMostrador = (p) => pedir(sb.rpc('mostrador_aprobar', { p }));
/** Un documento (PDF o JPG) de un crédito de mostrador. */
export async function subirDocMostrador(id, archivo) {
  const f = new FormData();
  f.set('id', id); f.set('archivo', archivo, archivo.name);
  return invocarBCRA(f, 'mostrador');
}

/** Elimina una solicitud de agencia y sus documentos (lo hace la función `agencias`: los archivos solo los toca ella). */
export async function eliminarSolicitud(id) {
  await invocarBCRA({ accion: 'eliminar', id }, 'agencias');
}

// ── Chat de las agencias (botón «M» del cotizador) y avisos al celular ──
// Las conversaciones y los celulares registrados no pasan por la API de la base (las tablas están cerradas): los
// lee y escribe la función `agencias` (acciones chat_* y push_*), que a la Mutual la reconoce por su sesión.
/** Las conversaciones (con la última línea de cada una) y cuántas esperan o tienen algo sin leer. */
export const chatsAgencias = () => invocarBCRA({ accion: 'chats' }, 'agencias');
/** Solo los números del aviso de la solapa. null si no se pudo saber (sin conexión o todavía sin publicar). */
export async function chatResumen() {
  try { return await invocarBCRA({ accion: 'chat_resumen' }, 'agencias'); } catch { return null; }
}
/** Una conversación entera; al abrirla queda como leída. */
export const verChat = (chat) => invocarBCRA({ accion: 'chat_ver', chat }, 'agencias');
export const responderChat = (chat, texto) => invocarBCRA({ accion: 'chat_responder', chat, texto }, 'agencias');
export const cerrarChat = (chat) => invocarBCRA({ accion: 'chat_cerrar', chat }, 'agencias');
export const eliminarChat = (chat) => invocarBCRA({ accion: 'chat_eliminar', chat }, 'agencias');
export const iniciarChat = (vendedor, texto) => invocarBCRA({ accion: 'chat_iniciar', vendedor, texto }, 'agencias');
/** La clave pública con la que el celular se registra para recibir avisos (la función crea el par la primera vez). */
export const claveAvisos = async () => (await invocarBCRA({ accion: 'push_clave' }, 'agencias')).publica;
export const registrarAvisos = (suscripcion, agente) => invocarBCRA({ accion: 'push_suscribir', suscripcion, agente }, 'agencias');
export const quitarAvisos = (endpoint) => invocarBCRA({ accion: 'push_quitar', suscripcion: { endpoint } }, 'agencias');
/** Manda un aviso de prueba a los celulares de esta cuenta: { enviados, fallidos, celulares }. */
export const probarAvisos = () => invocarBCRA({ accion: 'push_probar' }, 'agencias');

/**
 * Una consulta a InfoAuto (cotización de vehículos) por la función `infoauto`: la función guarda el
 * usuario y el token, acá solo se dice qué ruta pedir (/search/, /brands/, /models/{codia}/prices/…).
 * Devuelve lo que respondió InfoAuto. No se guarda nada en la base.
 */
export async function consultarInfoAuto(ruta, params = {}) {
  return (await invocarBCRA({ ruta, params }, 'infoauto')).resultado;
}

/**
 * Una lista de InfoAuto que viene por páginas (búsqueda, modelos de una marca): pide página tras página
 * hasta completar la búsqueda, con un tope de `maxPaginas` para no recorrer el catálogo (InfoAuto lo
 * considera mal uso). Saca repetidos por CODIA. Devuelve { lista, completa }.
 */
export async function consultarInfoAutoTodo(ruta, params = {}, maxPaginas = 10) {
  const lista = [], vistos = new Set();
  let completa = false;
  for (let pagina = 1; pagina <= maxPaginas; pagina++) {
    const r = await invocarBCRA({ ruta, params: { ...params, page: pagina, page_size: 100 } }, 'infoauto');
    const items = Array.isArray(r.resultado) ? r.resultado : [];
    let nuevos = 0;
    for (const m of items) {
      const k = m?.codia ?? (m?.id != null ? `id${m.id}` : JSON.stringify(m));
      if (vistos.has(k)) continue;
      vistos.add(k); lista.push(m); nuevos++;
    }
    const pg = r.paginacion || {};
    const totalPaginas = Number(pg.total_pages ?? pg.pages ?? pg.last_page);
    if (!items.length || !nuevos) { completa = true; break; }
    if (Number.isFinite(totalPaginas) && totalPaginas > 0) { if (pagina >= totalPaginas) { completa = true; break; } }
    else if (items.length < 100) { completa = true; break; }
  }
  return { lista, completa };
}

/** Consulta un CUIT en la Central de Deudores. Devuelve la consulta guardada, con su detalle. */
export async function consultarBCRA(cuit) {
  const c = (await invocarBCRA({ cuit })).consulta;
  DETALLES.set(c.id, c.resultado);
  return ponerLocal('consultas_bcra', DE.consultas_bcra(c));
}

/** Pregunta si un cheque está denunciado (extraviado, sustraído o adulterado). Devuelve la consulta guardada. */
export async function consultarCheque(entidad, numero) {
  const c = (await invocarBCRA({ accion: 'cheque', entidad, numero })).consulta;
  return ponerLocal('consultas_cheques', DE.consultas_cheques(c));
}

// Los bancos para elegir el del cheque: cambian muy de vez en cuando, así que la lista queda en el
// dispositivo unos días (es la misma para todos: no es un dato de nadie).
const ENTIDADES = 'cb.entidades';
const ENTIDADES_MS = 7 * 24 * 3600_000;
let entidadesEnMemoria = null;
export async function entidadesCheques() {
  if (entidadesEnMemoria) return entidadesEnMemoria;
  try {
    const c = JSON.parse(localStorage.getItem(ENTIDADES) || 'null'), guardada = bancosValidos(c?.lista);
    if (guardada.length && Date.now() - c.ts < ENTIDADES_MS) return (entidadesEnMemoria = guardada);
  } catch { /* sin almacenamiento: se pide */ }
  const bancos = bancosValidos((await invocarBCRA({ accion: 'entidades' })).entidades);
  if (!bancos.length) throw new Error('El BCRA no mandó la lista de bancos. Probá de nuevo en un momento.');
  entidadesEnMemoria = bancos;
  try { localStorage.setItem(ENTIDADES, JSON.stringify({ ts: Date.now(), lista: bancos })); } catch { /* sin espacio: queda en memoria */ }
  return bancos;
}
const bancosValidos = (x) => lista(x).filter((e) => Number.isInteger(e?.codigo) && typeof e?.nombre === 'string');
export const borrarConsultaCheque = (id) => eliminar('consultas_cheques', id);

// ───────────────────────── Casos de Estado de Deuda y Refinanciación ─────────────────────────
// `datos` es el formulario tal cual (nuevaRefi); las cuentas se rehacen al abrir el caso.

/** Guarda un caso nuevo. `deudor` es el id del deudor de origen o ''. */
export const crearCasoRefi = (nombre, deudor, datos) =>
  agregar('casos_refi', { nombre: nombre.trim(), deudor: deudor || null, datos });
/** Pisa un caso existente con lo que hay en pantalla (y, si viene, le cambia el nombre). */
export const actualizarCasoRefi = (id, rev, campos) => modificar('casos_refi', id, rev, campos);
export const borrarCasoRefi = (id) => eliminar('casos_refi', id);
/** Archiva un caso (convenio ya firmado) o lo vuelve a poner en curso. No toca el formulario guardado. */
export const archivarCasoRefi = (id, rev, archivar) => modificar('casos_refi', id, rev, { archivado: archivar ? new Date().toISOString() : null });

// ───────────────────────── Descuento de cheques ─────────────────────────
// Una fila por operación (filaDeForm de descuento.js); las cuentas las hace liquidarDescuento al mostrarla.

export const crearDescuento = (fila) => agregar('descuentos_cheques', fila);
export const guardarDescuento = (id, rev, fila) => modificar('descuentos_cheques', id, rev, fila);
export const borrarDescuento = (id) => eliminar('descuentos_cheques', id);
/**
 * Cobrado, rechazado o de vuelta en cartera, para un cheque. Como cambiarDeudor: si la operación cambió en otro
 * lado, se vuelve a aplicar sobre la versión nueva, así marcar un cheque nunca pisa lo que hizo el otro.
 */
export async function estadoCheque(opId, chequeId, estado, fecha, nota) {
  let actual = D.descuentos_cheques.find((x) => x.id === opId);
  for (let intento = 0; intento < 3; intento++) {
    if (!actual) throw Object.assign(new Error('Esta operación fue eliminada desde otro lugar'), { code: 'no-existe' });
    const cheques = actual.cheques.map((c) => (c.id === chequeId ? { ...c, estado, fecha_estado: estado === 'cartera' ? '' : fecha, ...(nota != null ? { nota } : {}) } : c));
    if (!cheques.some((c) => c.id === chequeId)) throw Object.assign(new Error('Ese cheque ya no está en la operación'), { code: 'no-existe' });
    const r = await modificar('descuentos_cheques', opId, actual.rev, { cheques });
    if (r.fila) return r;
    actual = r.actual;
  }
  throw new Error('La operación cambió varias veces seguidas desde otro lugar. Probá de nuevo.');
}

/** Lo que respondió el BCRA en una consulta (se lee una vez y queda en memoria). */
export async function detalleConsulta(id) {
  if (DETALLES.has(id)) return DETALLES.get(id);
  const f = await pedir(sb.from('consultas_bcra').select('resultado').eq('id', id).maybeSingle());
  if (!f) throw Object.assign(new Error('Esa consulta fue eliminada desde otro lugar'), { code: 'no-existe' });
  DETALLES.set(id, f.resultado);
  return f.resultado;
}
export const detalleGuardado = (id) => DETALLES.get(id) || null;
export async function borrarConsulta(id) { await eliminar('consultas_bcra', id); DETALLES.delete(id); }

// ───────────────────────── Chat con Claude ─────────────────────────
// La función `chat` de Supabase (supabase/functions/chat), con `app: 'cobranzas'` para que use las
// herramientas de deudores. La clave de la API vive allá y no llega nunca al navegador.

/**
 * Devuelve { nuevos, cambios, acciones, aviso? }. Si falla, lanza un error con `mensaje` para
 * mostrar y `codigo` ('sin_clave', 'larga', 'red', 'claude'…).
 */
export async function preguntarAClaude({ historial, texto, notas }) {
  if (!sb) throw Object.assign(new Error('La app no está conectada a su base de datos'), { codigo: 'sin_configurar' });
  let r;
  try { r = await sb.functions.invoke('chat', { body: { app: 'cobranzas', historial, texto, notas } }); } catch (e) { throw marcar(e); }
  if (r.error) {
    let detalle = null;
    try { detalle = await r.error.context?.json(); } catch { /* sin cuerpo */ }
    const status = r.error.context?.status;
    const sinRed = r.error.name === 'FunctionsFetchError';
    const e = new Error(detalle?.mensaje || (sinRed ? 'Sin conexión: el mensaje no se envió' : 'Claude no pudo responder. Probá de nuevo.'));
    e.codigo = detalle?.error || (sinRed ? 'red' : 'claude');
    e.status = status;
    if (sinRed) ponerEnLinea(false);
    if (status === 401) e.sinSesion = true;
    throw e;
  }
  ponerEnLinea(true);
  if (r.data?.cambios) sincronizar(); // por si el tiempo real no avisó
  return r.data;
}

/** La conversación guardada en este dispositivo (se borra al cerrar sesión, con el resto de la copia). */
export function leerChat() {
  try {
    const c = JSON.parse(localStorage.getItem(CHAT) || 'null');
    return c && c.uid === D.usuario?.id && c.forma === FORMA && Array.isArray(c.mensajes) ? c : null;
  } catch { return null; }
}
export function guardarChat(estado) {
  if (!D.usuario) return;
  try { localStorage.setItem(CHAT, JSON.stringify({ forma: FORMA, uid: D.usuario.id, ...estado })); } catch { /* sin espacio: sigue andando, sin guardarla */ }
}

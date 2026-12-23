// Cotizador de créditos prendarios para agencias y concesionarias (Asociación Mutual Bell).
//
// El vendedor elige marca, modelo, versión y año, y ve las condiciones del crédito de la Mutual. Todo lo
// pide a la función `agencias` de Supabase, que es la que consulta los valores de los vehículos y NUNCA
// los devuelve: acá no llega ni el valor ni el código del vehículo (licencia de la guía de precios), solo
// el monto máximo, las cuotas y las tasas. La app no lee la base: a las agencias la API les está cerrada.
//
// Un usuario de la Mutual (miembro del gestor) entra en «vista previa», sin enviar nada. La administración
// (solicitudes, parámetros, agencias y cotizaciones) está en el panel máster (master/).
//
// El recorrido de la agencia: 1) CUIT del cliente → BCRA (verde «Continuar»; amarillo o sin antecedentes
// «Continuar – Sujeto a revisión»; rojo también «Continuar – Sujeto a revisión», desde el 25/11/2026); 2) vehículo y crédito; 3) si quieren avanzar: ingresos
// demostrables (sin eso no sigue) y el ingreso mensual (la cuota no puede pasar el 45 %); cómo obtiene los
// ingresos; 4) su documentación; 5) datos del cliente con la suya; y se envía todo a la Mutual.
import { esLogo, iniciales } from './perfil.js?v=20261218a';
import { icono, iconoWa, rotuloMenu } from './iconos.js?v=20261218a';
import { htmlHoja, imprimir } from './hoja.js?v=20261218a';
import { iniciarChat, apagarChat } from './chat.js?v=20261223e';
import { CATEGORIAS, DOCS, MONOTRIBUTO_CATEGORIAS, monotributoValido, DOCS_NO_ASOCIADA, MAX_BYTES, MAX_ARCHIVOS, docsPermitidos, dniDelCuit, esJuridica, relacionCuota, revisarDatos, tipoArchivo, evaluarControl } from './solicitud.js?v=20261221a';
import { adjuntarDelCliente, cambioLink, clicLink, htmlLink, iniciarLink } from './link.js?v=20261218a';
import { completarCP, completarDepto, completarProvincia } from './cp.js?v=20261218a';
import { clicAvisos, htmlAvisos, iniciarAvisos, prepararAvisos, soltarAvisos } from './avisos.js?v=20261218a';

const cfg = window.GESTOR_CONFIG || {};
// «Nuevo crédito» del panel máster: esta misma pantalla, dentro del panel (en su contenedor #nuevo, sin cambiar de página), para quien se presenta en la Mutual. Usa la
// sesión del panel (no pide ingresar de nuevo), no tiene los pasos de ingresos ni de documentación y termina en
// «Aprobar crédito» (pedido de la persona del 27/11/2026). Los permisos los controlan la base y las funciones.
const MOSTRADOR = !!document.getElementById('nuevo');
// En el panel conviven dos pantallas en la misma página: acá solo se atiende lo que pasa dentro de la nuestra.
const ajeno = (e) => MOSTRADOR && !e.target.closest?.('#nuevo');
const [PANEL, MUTUAL] = MOSTRADOR
  ? await Promise.all([import('../cobranzas/datos.js'), import('./master/mostrador.js?v=20261218a')])
  : [null, null];
// Sesión propia, no la del gestor ('gestor.sesion', que comparten el gestor, Cobranzas y Prenda): así entrar acá
// con la cuenta de una agencia no saca a la persona de sus apps en ese mismo navegador, ni al revés.
const sb = !MOSTRADOR && window.supabase && cfg.url && cfg.key && window.top === window.self
  ? window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'agencias.sesion' } })
  : null;

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plata = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString('es-AR')}`;
const pct = (n) => `${(Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const soloNumero = (s) => Number(String(s ?? '').replace(/[^\d]/g, '')) || 0;
const fechaHora = (s) => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };

const S = {
  fase: 'cargando', // cargando | ingreso | clave | sinacceso | app
  error: '', ocupado: false,
  yo: null, // { agencia, miembro, clave_temporal, habilitado, plazos, leyenda, contacto }
  vista: 'cotizar', // cotizar | solicitudes (agencia) | admin (Mutual)
  marcas: null, marca: '', modelos: null, modelo: '', versiones: null, version: '', anios: null, anio: '', buscaVer: '',
  plazo: 0, monto: '', cuotaMax: '', modo: 'monto', cargando: '', res: null, // modo: monto | cuota (qué dato se escribe)
  verBcra: false, verAuto: false, perfilBajo: false, // pasos ya hechos, en un renglón; encabezado bajo después de la primera pantalla
  foto: null, // { ref, src }: la foto de la versión elegida (src null si no hay); la pide `cargarFoto`
  cuit: '', bcra: null, bcraError: '', continuo: false, confirmarOtro: false, sols: null, cots: null, elimCot: '', elimTodas: false, novedades: null,
  sol: null, // la solicitud que se está armando (nuevaSol)
  rap: null, // simulación rápida (solo la agencia marcada; `nuevaRapida`)
  mut: { monto: '', tasa: '', gastos: null, gastosAbierto: false, abierto: false, base: null, tasaUsada: null, pct: 0, avisos: [], error: '' }, // solo en «Nuevo crédito» del panel
  ajustes: null,
};

/** Lo que la agencia va cargando de la solicitud. `docs`: casillero → [{file, nombre}] (los archivos quedan en el
 *  navegador hasta que se envía). `envio`: la solicitud ya creada en la base, si una subida quedó a medias. */
function nuevaSol() {
  return {
    abierta: false, ingresos: null, ingreso: '', categoria: '', monotributo: '', docs: {}, chk: {},
    actividad: '', notas: '', dni: '', nacionalidad: 'Argentina', nacimiento: '', dom_calle: '', dom_numero: '', dom_piso: '', dom_depto: '', dom_cp: '', cpPuesto: '', dom_localidad: '', dom_departamento: '', deptoPuesto: '', dom_provincia: '', provinciaPuesta: '', estado_civil: '', matrimonio_lugar: '', matrimonio_fecha: '', conyuge_nombre: '', conyuge_dni: '', conyuge_nacionalidad: 'Argentina', conyuge_domicilio: '', conyuge_nacimiento: '', representante_nombre: '', representante_dni: '', representante_cargo: '', asociado: '', celular: '', cbu: '', alias: '', conformidad: false,
    cuenta: '', cuenta_titular: '', cuenta_cuit: '', cuenta_relacion: '',
    errores: [], error: '', enviando: false, progreso: '', preparando: 0, enviada: false, envio: null,
  };
}
S.sol = nuevaSol();

// ───────────────────────── Red ─────────────────────────
/** En el panel, la consulta al BCRA es la que queda guardada (la aprobación la exige); acá se le da la forma que usa esta pantalla. */
async function bcraDeLaMutual(cuit) {
  const c = await PANEL.consultarBCRA(cuit);
  const periodos = (await PANEL.detalleConsulta(c.id))?.deudas?.periodos || [];
  const ultimo = periodos.reduce((a, p) => (!a || String(p.periodo) > String(a.periodo) ? p : a), null);
  const bancos = (ultimo?.entidades || []).map((e) => ({ entidad: String(e?.entidad || 'Entidad sin nombre').trim(), situacion: Number(e?.situacion) || 0, monto: Math.round((Number(e?.monto) || 0) * 1000) }))
    .sort((a, b) => b.situacion - a.situacion || b.monto - a.monto);
  return { consulta: c.id, cuit, denominacion: c.denominacion, semaforo: c.semaforo, periodo: c.periodo, deuda_total: Number(c.deuda_total) || 0, bancos };
}

async function fn(cuerpo, funcion = 'agencias') {
  if (MOSTRADOR) return cuerpo.accion === 'bcra' ? bcraDeLaMutual(cuerpo.cuit) : PANEL.cotizadorMutual(cuerpo);
  if (!sb) throw new Error('El cotizador no está configurado.');
  let r;
  try { r = await sb.functions.invoke(funcion, { body: cuerpo }); } catch { throw new Error('Sin conexión: probá de nuevo en un momento.'); }
  if (r.error) {
    let d = null;
    try { d = await r.error.context?.json(); } catch { /* sin cuerpo */ }
    const e = new Error(d?.mensaje || (r.error.name === 'FunctionsFetchError' ? 'Sin conexión: probá de nuevo en un momento.' : 'No se pudo completar la consulta. Probá de nuevo en un momento.'));
    e.codigo = d?.error || ''; e.status = r.error.context?.status;
    throw e;
  }
  return r.data;
}

function falla(e) {
  if (e?.status === 401 || e?.codigo === 'sin_sesion') { salir(); return; }
  if (e?.codigo === 'sin_acceso') { S.fase = 'sinacceso'; render(); return; }
  if (e?.codigo === 'clave_temporal') { S.fase = 'clave'; render(); return; }
  S.error = e?.message || 'No se pudo completar la consulta.';
  render();
}

// ───────────────────────── Sesión ─────────────────────────
let avisarAprobado = () => {}, montando = false;
/** El panel la llama cada vez que se abre «Nuevo crédito». Lo cargado queda mientras se miran las otras solapas.
 *  Usa la sesión del panel: el ingreso y la salida son de él (al salir, el panel recarga la página y no queda nada). */
export async function montarMostrador(ajustes, alAprobar) {
  avisarAprobado = alAprobar; S.ajustes = ajustes || {};
  if (montando) return;
  montando = true;
  const primera = S.fase !== 'app';
  if (primera) { S.fase = 'cargando'; S.error = ''; }
  render();
  try {
    const yo = await fn({ accion: 'yo' }); // se vuelve a pedir: los plazos pueden haber cambiado en Parámetros
    if (!yo.miembro) throw Object.assign(new Error('Esta cuenta no es de la Mutual.'), { codigo: 'sin_acceso' });
    const cambio = JSON.stringify(yo) !== JSON.stringify(S.yo);
    S.yo = yo;
    if (primera) { S.fase = 'app'; S.plazo = yo.plazos?.[(yo.plazos?.length || 1) - 1] || 0; render(); }
    else if (cambio) { if (!yo.plazos?.includes(S.plazo)) { S.plazo = yo.plazos?.[(yo.plazos?.length || 1) - 1] || 0; S.res = null; } render(); }
    if (!S.marcas) cargarMarcas();
  } catch (e) { console.error(e); if (primera) { S.fase = 'error'; S.error = PANEL.mensaje(e, 'no se pudo abrir'); render(); } }
  montando = false;
}

async function arrancar() {
  if (!sb) { S.fase = 'ingreso'; S.error = 'El cotizador no está configurado.'; render(); return; }
  // «Entrar con otra cuenta», desde el panel: cierra solo la sesión del cotizador en este dispositivo.
  if (new URLSearchParams(location.search).has('agencia')) {
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    history.replaceState(null, '', location.pathname);
  }
  const { data } = await sb.auth.getSession();
  if (!data.session) { S.fase = 'ingreso'; render(); return; }
  await cargarYo();
}

async function cargarYo() {
  S.fase = 'cargando'; render();
  try {
    S.yo = await fn({ accion: 'yo' });
    // La cuenta de la Mutual no tiene pantalla propia acá: va directo al panel, que es una sola pantalla con todo.
    if (S.yo.miembro) { location.replace('master/'); return; }
    if (S.yo.clave_temporal) { S.fase = 'clave'; render(); return; }
    S.fase = 'app'; S.plazo = S.yo.plazos?.includes(S.plazo) ? S.plazo : S.yo.plazos?.[(S.yo.plazos?.length || 1) - 1] || 0;
    render();
    iniciarChat(fn, !!S.yo.chat);
    latir();
    // La tarjeta de avisos solo está en «Mis solicitudes» y bajo «Solicitud enviada»: no se redibuja lo que se está escribiendo.
    if (S.yo.habilitado) iniciarAvisos(fn, () => { if (S.fase === 'app' && (S.vista === 'solicitudes' || S.sol?.enviada)) render(); });
    // Tocar un aviso con el cotizador cerrado lo abre en «Mis solicitudes».
    if (location.hash === '#solicitudes') { history.replaceState(null, '', location.pathname + location.search); abrirMisSolicitudes(); }
    else mirarNovedades();
  } catch (e) {
    if (e.status === 401 || e.codigo === 'sin_sesion') { await sb.auth.signOut().catch(() => {}); S.fase = 'ingreso'; S.error = ''; render(); return; }
    if (e.codigo === 'sin_acceso') { S.fase = 'sinacceso'; render(); return; }
    S.fase = 'ingreso'; S.error = e.message; render();
  }
}

async function ingresar(email, clave) {
  S.ocupado = true; S.error = ''; render();
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: clave });
  S.ocupado = false;
  if (error) {
    S.error = error.code === 'invalid_credentials' ? 'Email o contraseña incorrectos.'
      : error.status === 429 ? 'Demasiados intentos seguidos. Esperá un momento.' : 'No se pudo ingresar. Probá de nuevo.';
    render(); return;
  }
  await cargarYo();
}

async function cambiarClave(a, b) {
  if (a.length < 10) { S.error = 'La contraseña tiene que tener al menos 10 caracteres.'; render(); return; }
  if (a !== b) { S.error = 'Las dos contraseñas no coinciden.'; render(); return; }
  S.ocupado = true; S.error = ''; render();
  const { error } = await sb.auth.updateUser({ password: a });
  if (error) { S.ocupado = false; S.error = error.code === 'same_password' ? 'Tiene que ser distinta de la actual.' : error.code === 'weak_password' ? 'Esa contraseña es muy fácil de adivinar.' : 'No se pudo cambiar la contraseña.'; render(); return; }
  try { await fn({ accion: 'clave_definida' }); } catch { /* se vuelve a pedir la próxima vez */ }
  S.ocupado = false;
  await cargarYo();
}

async function salir(explicito = false) {
  if (MOSTRADOR) { location.reload(); return; } // la sesión se maneja en el panel
  apagarChat();
  if (explicito) await soltarAvisos(); // al tocar «Salir», este celular deja de recibir los avisos de esta cuenta
  try { await sb?.auth.signOut(); } catch { /* igual se limpia */ }
  Object.assign(S, { fase: 'ingreso', yo: null, error: '', marcas: null, marca: '', modelos: null, modelo: '', versiones: null, version: '', anios: null, anio: '', buscaVer: '', res: null, vista: 'cotizar', cuit: '', bcra: null, bcraError: '', continuo: false, confirmarOtro: false, monto: '', cuotaMax: '', modo: 'monto', verBcra: false, verAuto: false, sols: null, cots: null, sol: nuevaSol(), rap: null });
  render();
}

// ───────────────────────── El cliente (BCRA) ─────────────────────────
const soloDigitos = (x) => String(x ?? '').replace(/\D/g, '');
/** Dígito verificador del CUIT/CUIL (el mismo control que hace la función antes de preguntar al BCRA). */
function cuitValido(c) {
  if (!/^\d{11}$/.test(c)) return false;
  const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let v = 11 - (p.reduce((a, k, i) => a + k * +c[i], 0) % 11);
  if (v === 11) v = 0;
  return v !== 10 && v === +c[10];
}
const cuitLindo = (c) => (/^\d{11}$/.test(c) ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c);
/** Los guiones solos, mientras se escribe. */
function conGuiones(d) {
  return d.length > 10 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d.length > 2 ? `${d.slice(0, 2)}-${d.slice(2)}` : d;
}
/** El aviso de la patente: solo dice si el número está bien armado (dígito verificador), no de quién es. */
function estadoCuit(texto) {
  const d = soloDigitos(texto);
  if (d.length < 11) return { clase: '', texto: '' };
  return d.length === 11 && cuitValido(d) ? { clase: 'ok', texto: '✓ El número está bien armado' } : { clase: 'mal', texto: 'Revisá los números: hay un error' };
}
function escribirCuit(campo) {
  const antes = campo.value, d = soloDigitos(antes);
  // Con más de 11 números no se acomoda nada: se ve lo escrito, con el aviso de error.
  if (d.length <= 11) {
    const nuevo = conGuiones(d);
    if (nuevo !== antes) {
      const cifras = soloDigitos(antes.slice(0, campo.selectionStart ?? antes.length)).length;
      campo.value = nuevo;
      let pos = 0; for (let n = 0; pos < nuevo.length && n < cifras; pos++) if (/\d/.test(nuevo[pos])) n++;
      campo.setSelectionRange(pos, pos);
    }
  }
  S.cuit = campo.value;
  const e = estadoCuit(S.cuit), p = campo.closest('.patente'), aviso = $('#estadoCuit');
  for (const el of [p, aviso]) { el?.classList.toggle('ok', e.clase === 'ok'); el?.classList.toggle('mal', e.clase === 'mal'); }
  if (aviso) aviso.textContent = e.texto;
}
/** Lo que ve la agencia según el color del BCRA. Amarillo, rojo y sin antecedentes siguen, pero «sujeto a revisión». */
const SEMAFORO = {
  verde: { color: 'Verde', accion: 'Continuar', texto: 'sin atrasos informados en el sistema financiero.', sigue: true },
  amarillo: { color: 'Amarillo', accion: 'Continuar – Sujeto a revisión', texto: 'tiene alguna observación en el sistema financiero. La Mutual la va a revisar.', sigue: true },
  sin_datos: { color: 'Sin antecedentes', accion: 'Continuar – Sujeto a revisión', texto: 'no figura con deudas en el sistema financiero. La Mutual lo va a revisar.', sigue: true },
  sin_consulta: { color: 'Sin consulta', accion: 'Continuar sin consulta BCRA', texto: 'el BCRA no respondió. Es solo para probar: sin consulta no se puede enviar una solicitud.', sigue: true },
  rojo: { color: 'Rojo', accion: 'Continuar – Sujeto a revisión', texto: 'tiene atrasos o cheques rechazados informados. Podés seguir con la simulación y la solicitud: la Mutual lo va a revisar. Al final, en «Notas y aclaraciones», contanos si la deuda ya está paga o si hay algo para explicar.', sigue: true },
};

async function consultarCliente() {
  const cuit = soloDigitos(S.cuit);
  if (cuit.length !== 11) { S.bcraError = 'El CUIT o CUIL tiene que tener 11 números.'; render(); return; }
  if (!cuitValido(cuit)) { S.bcraError = 'Ese CUIT o CUIL no existe: revisá los números.'; render(); return; }
  Object.assign(S, { cargando: 'bcra', bcraError: '', bcra: null, continuo: false, verBcra: false, verAuto: false, res: null, sol: nuevaSol() }); render();
  try { S.bcra = await fn({ accion: 'bcra', cuit }); } catch (e) {
    S.cargando = '';
    if (e?.status === 401 || ['sin_sesion', 'sin_acceso', 'clave_temporal'].includes(e?.codigo)) { falla(e); return; }
    S.bcraError = e.message; render(); return;
  }
  S.cargando = ''; render();
  if (!S.marcas) cargarMarcas();
}

function otroCliente() {
  // Si ya cargó datos o documentos de este cliente, pide que lo confirme con un segundo toque.
  if (S.sol.abierta && !S.sol.enviada && !S.confirmarOtro) { S.confirmarOtro = true; render(); return; }
  Object.assign(S, { cuit: '', bcra: null, bcraError: '', continuo: false, confirmarOtro: false, res: null, monto: '', cuotaMax: '', modo: 'monto', verBcra: false, verAuto: false, sol: nuevaSol() });
  render();
}

// ───────────────────────── La solicitud ─────────────────────────
const hoy = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD, en la hora del teléfono
const tope = () => S.yo?.relacion_max || Number(S.ajustes?.relacion_max) || 45; // en la Mutual sale de Parámetros
/** Persona jurídica (CUIT 30, 33 o 34): sus ingresos son siempre como responsable inscripto y se piden los datos de la empresa. */
const juridica = () => esJuridica(S.bcra?.cuit);
const asociadoDe = (L) => (L.asociado === 'si' ? true : L.asociado === 'no' ? false : undefined);
const relacionActual = () => (S.res?.financiable ? relacionCuota(S.res.cuota, soloNumero(S.sol.ingreso)) : null);
const relacionOk = () => S.sol.ingresos === true && relacionActual() !== null && relacionActual() <= tope();
const porcentaje = (n) => (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 });
const tamano = (n) => (n >= 1048576 ? `${(n / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const LADO_FOTO = 2000; // px: se leen bien recibos y declaraciones, y cada foto queda en menos de 1 MB

function abrirSolicitud() {
  const L = S.sol;
  L.abierta = true; S.verAuto = false;
  if (juridica()) { L.ingresos = true; L.categoria = 'inscripto'; } // no hay que preguntarlo
  else if (!L.dni) L.dni = dniDelCuit(S.bcra?.cuit);
  render();
  $('#pasoIngresos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Un PDF va como está; una foto (también PNG o las del iPhone) se achica y se pasa a JPG. */
async function prepararArchivo(f) {
  const nombre = f.name || 'archivo';
  const cabeza = new Uint8Array(await f.slice(0, 8).arrayBuffer());
  const tipo = tipoArchivo(cabeza);
  if (tipo?.ext === 'pdf') {
    if (f.size > MAX_BYTES) throw new Error(`«${nombre}» pesa más de 10 MB: mandalo más liviano o como fotos.`);
    return f;
  }
  let bmp;
  try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch {
    if (tipo?.ext === 'jpg' && f.size <= MAX_BYTES) return f;
    throw new Error(`«${nombre}» no es un PDF ni una foto que se pueda leer.`);
  }
  const k = Math.min(1, LADO_FOTO / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  const cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); // una captura con transparencia no queda negra
  cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close?.();
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob || blob.size > MAX_BYTES) throw new Error(`No se pudo preparar «${nombre}». Probá con otra foto o en PDF.`);
  return new File([blob], `${nombre.replace(/\.[^.]*$/, '') || 'foto'}.jpg`, { type: 'image/jpeg' });
}

/** Checklist automático (a prueba, migración 0068): le pregunta a la función de qué documento es el archivo. Nunca frena la carga. */
async function clasificarArchivo(x) {
  if (!S.yo?.clasificar_docs || MOSTRADOR) return;
  x.leyendo = true; render();
  try {
    const fd = new FormData();
    fd.append('accion', 'clasificar'); fd.append('archivo', x.file, x.nombre);
    const r = await fn(fd);
    x.docs = Array.isArray(r?.docs) ? r.docs : [];
  } catch (e) {
    if (e?.status === 401 || e?.codigo === 'sin_sesion') { falla(e); return; }
    x.docs = null; x.sinLeer = true;
  }
  x.leyendo = false; render();
}

async function agregarArchivos(slot, files) {
  const L = S.sol, d = DOCS[slot];
  if (!d) return;
  L.error = '';
  for (const f of files) {
    if ((L.docs[slot]?.length || 0) >= d.max) { L.error = `En «${d.titulo}» van hasta ${d.max} archivos.`; break; }
    L.preparando++; render();
    try { const listo = await prepararArchivo(f); const x = { file: listo, nombre: listo.name }; (L.docs[slot] ||= []).push(x); clasificarArchivo(x); } catch (e) { L.error = e.message; }
    L.preparando--;
  }
  render();
}

/** Los documentos que se sacan con la cámara del celular, cada uno con su nombre (la Mutual los ve ordenados por ese nombre). */
// Los tres primeros son fijos; el resto depende de cómo el cliente obtiene sus ingresos (`para`).
const TIPOS_FOTO = [
  { k: 'dni', t: 'DNI (ambos lados)' },
  { k: 'servicio', t: 'Impuesto o servicio' },
  { k: 'titulo', t: 'Título del automotor' },
  { k: 'recibo', t: 'Recibos de sueldo (últimos 3)', para: 'dependencia' },
  { k: 'constancia', t: 'Constancia de inscripción', para: ['monotributo', 'inscripto'] },
  { k: 'pagos_mono', t: 'Últimos 3 pagos del monotributo', para: 'monotributo' },
  { k: 'ddjj_ganancias', t: 'DDJJ de Ganancias (la última)', para: 'inscripto' },
  { k: 'ddjj_iva', t: 'DDJJ de IVA (últimas 3)', para: 'inscripto' },
  // Solo una persona jurídica que no es asociada a la Mutual (nov 2026).
  { k: 'estatuto', t: 'Estatuto social', noasoc: true },
  { k: 'acta', t: 'Última acta de autoridades', noasoc: true },
  { k: 'balance', t: 'Último balance certificado y aprobado', noasoc: true },
  { k: 'dni_socios', t: 'DNI de los socios', noasoc: true },
];
/** Los botones que corresponden: los fijos, los de cómo obtiene sus ingresos y, en una empresa no asociada, los de la sociedad. */
function tiposFoto(cat) {
  const noAsoc = juridica() && asociadoDe(S.sol) === false;
  return TIPOS_FOTO.filter((x) => (x.noasoc ? noAsoc : !x.para || [].concat(x.para).includes(cat)))
    .map((x) => (x.k === 'dni' && juridica() ? { ...x, t: 'DNI del representante (ambos lados)' } : x));
}

/** Tilda sola la lista de control cuando ya se sacó la foto que corresponde (la agencia la puede destildar). */
function tildarSegunFoto(k) {
  const L = S.sol, c = (L.chk ||= {}), n = (t) => (L.docs.documentacion || []).filter((x) => x.tipo === t).length;
  if (k === 'dni') { if (n('dni') >= 2) c.dni = true; }
  else if (['servicio', 'titulo', 'estatuto', 'acta', 'balance', 'dni_socios'].includes(k)) c[k] = true;
  else if (k === 'recibo') c.ing0 = true;
  else if (k === 'constancia') c.ing0 = true;
  else if (k === 'pagos_mono') c.ing1 = true;
  else if (k === 'ddjj_ganancias' || k === 'ddjj_iva') { if (n('ddjj_ganancias') && n('ddjj_iva')) c.ing1 = true; }
}

/** Una foto sacada con la cámara: se achica como cualquier otra y queda con el nombre del documento («DNI (frente).jpg»). */
async function agregarFoto(k, files) {
  const L = S.sol, tipo = tiposFoto(L.categoria).find((x) => x.k === k), slot = 'documentacion', d = DOCS[slot];
  if (!tipo) return;
  L.error = '';
  for (const f of files) {
    if ((L.docs[slot]?.length || 0) >= d.max) { L.error = `Van hasta ${d.max} archivos.`; break; }
    L.preparando++; render();
    try {
      const listo = await prepararArchivo(f);
      const usados = new Set((L.docs[slot] || []).map((x) => x.nombre));
      const ext = listo.type === 'application/pdf' ? 'pdf' : 'jpg';
      let n = 1, nombre = `${tipo.t}.${ext}`;
      while (usados.has(nombre)) { n++; nombre = `${tipo.t} ${n}.${ext}`; }
      const x = { file: new File([listo], nombre, { type: listo.type }), nombre, tipo: k };
      (L.docs[slot] ||= []).push(x);
      tildarSegunFoto(k);
      clasificarArchivo(x);
    } catch (e) { L.error = e.message; }
    L.preparando--;
  }
  render();
}

function quitarArchivo(slot, i) {
  const L = S.sol;
  L.docs[slot]?.splice(i, 1);
  L.envio = null; // si ya se había subido, la solicitud se arma de nuevo (la base descarta la anterior y sus archivos)
  render();
}

iniciarLink({
  fn: (cuerpo) => fn(cuerpo, 'docs-cliente'),
  redibujar: () => render(),
  consulta: () => (!MOSTRADOR && S.yo && !S.yo.miembro ? S.bcra?.consulta || '' : ''),
  juridica: () => juridica(),
  pedibles: () => tiposFoto(S.sol.categoria).map((x) => x.k),
  sugeridos: () => tiposFoto(S.sol.categoria).map((x) => x.k).filter((k) => k !== 'titulo'),
});

function revisarSolicitud() {
  const L = S.sol, errores = [];
  const rd = revisarDatos({ actividad: L.actividad, notas: L.notas, dni: L.dni, nacionalidad: L.nacionalidad, nacimiento: L.nacimiento, dom_calle: L.dom_calle, dom_numero: L.dom_numero, dom_piso: L.dom_piso, dom_depto: L.dom_depto, dom_cp: L.dom_cp, dom_localidad: L.dom_localidad, dom_departamento: L.dom_departamento, dom_provincia: L.dom_provincia, estado_civil: L.estado_civil, matrimonio_lugar: L.matrimonio_lugar, matrimonio_fecha: L.matrimonio_fecha,
    conyuge_nombre: L.conyuge_nombre, conyuge_dni: L.conyuge_dni, conyuge_nacionalidad: L.conyuge_nacionalidad, conyuge_domicilio: L.conyuge_domicilio, conyuge_nacimiento: L.conyuge_nacimiento,
    representante_nombre: L.representante_nombre, representante_dni: L.representante_dni, representante_cargo: L.representante_cargo, asociado: asociadoDe(L),
    celular: L.celular, cbu: L.cbu, alias: L.alias, cuenta: L.cuenta, cuenta_titular: L.cuenta_titular, cuenta_cuit: L.cuenta_cuit, cuenta_relacion: L.cuenta_relacion }, hoy(), juridica(), { mutual: MOSTRADOR });
  if (rd.errores) errores.push(...rd.errores);
  // Monotributista: la agencia tiene que decir en qué categoría (A a K) está el cliente (pedido de la persona, 21/12/2026).
  const monotributista = !MOSTRADOR && !juridica() && L.categoria === 'monotributo';
  if (monotributista && !monotributoValido(L.monotributo)) errores.push('Elegí la categoría del monotributo del cliente (de la A a la K).');
  if (monotributista && monotributoValido(L.monotributo)) rd.datos.monotributo_categoria = L.monotributo;
  if (!MOSTRADOR && !L.conformidad) errores.push('Marcá que el cliente está de acuerdo con enviar sus datos y documentos a la Mutual.');
  return { errores, datos: rd.datos };
}

async function enviarSolicitud() {
  const L = S.sol;
  if (L.enviando || L.preparando || S.yo.miembro || !relacionOk()) return;
  const { errores, datos } = revisarSolicitud();
  L.errores = errores; L.error = '';
  if (errores.length) { render(); $('#erroresSol')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const r = S.res;
  const cuerpo = { accion: 'solicitar', consulta: S.bcra.consulta, ref: S.version, anio: r.anio, cuotas: r.cuotas, monto: r.monto, vehiculo: r.vehiculo,
    ingresos: true, ingreso: soloNumero(L.ingreso), categoria: L.categoria, cuit: S.bcra.cuit, datos, consentimiento: true };
  const firma = JSON.stringify(cuerpo);
  const permitidos = docsPermitidos(L.categoria, r.anio);
  const archivos = Object.entries(L.docs).filter(([k]) => permitidos.includes(k)).flatMap(([slot, xs]) => xs.map((x) => ({ slot, x })));
  L.enviando = true; L.progreso = 'Enviando la solicitud…'; render();
  try {
    // Si una subida anterior quedó a medias con estos mismos datos, sigue desde ahí.
    if (!L.envio || L.envio.firma !== firma) L.envio = { id: (await fn(cuerpo)).id, firma, subidos: new Set() };
    let n = 0;
    for (const { slot, x } of archivos) {
      n++;
      if (L.envio.subidos.has(x)) continue;
      L.progreso = `Subiendo archivo ${n} de ${archivos.length}…`; render();
      const fd = new FormData();
      fd.append('accion', 'archivo'); fd.append('id', L.envio.id); fd.append('slot', slot); fd.append('archivo', x.file, x.nombre);
      await fn(fd);
      L.envio.subidos.add(x);
    }
    L.progreso = 'Enviando…'; render();
    await fn({ accion: 'enviar', id: L.envio.id, chk: checklistFinal(L) });
    // Lo que subió el cliente por su link se suma recién con la solicitud enviada: así un reintento no lo puede perder.
    try { await adjuntarDelCliente(L.envio.id); } catch { L.sinCliente = true; }
    L.enviada = true; L.envio = null; S.sols = null;
  } catch (e) {
    L.enviando = false; L.progreso = '';
    if (e?.status === 401 || ['sin_sesion', 'sin_acceso'].includes(e?.codigo)) { falla(e); return; }
    if (['solicitud', 'consulta'].includes(e?.codigo)) L.envio = null;
    L.error = e.message; render(); return;
  }
  L.enviando = false; L.progreso = ''; render();
  $('#resultado')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function cargarSolicitudes() {
  S.sols = null; render();
  try { S.sols = (await fn({ accion: 'solicitudes' })).solicitudes || []; } catch (e) { S.sols = []; falla(e); return; }
  S.novedades = new Set(conNovedad(S.sols).map((x) => x.id)); // se marcan en la lista; después ya se dan por vistas
  marcarVistas();
  render();
}

async function cargarCotizaciones() {
  S.cots = null; render();
  try { S.cots = (await fn({ accion: 'cotizaciones' })).cotizaciones || []; } catch (e) { S.cots = []; falla(e); return; }
  render();
}

// ───────────────────────── Elegir el auto ─────────────────────────
async function cargarMarcas() {
  S.cargando = 'marcas'; S.error = ''; render();
  try { S.marcas = (await fn({ accion: 'marcas' })).marcas || []; } catch (e) { S.cargando = ''; falla(e); return; }
  S.cargando = ''; render();
}

async function elegirMarca(id) {
  Object.assign(S, { marca: id, modelos: null, modelo: '', versiones: null, version: '', anios: null, anio: '', buscaVer: '', res: null, error: '' });
  if (!id) { render(); return; }
  S.cargando = 'modelos'; render();
  try { S.modelos = (await fn({ accion: 'modelos', marca: Number(id) })).modelos || []; } catch (e) { S.cargando = ''; falla(e); return; }
  S.cargando = ''; render();
}

async function elegirModelo(id) {
  Object.assign(S, { modelo: id, versiones: null, version: '', anios: null, anio: '', buscaVer: '', res: null, error: '' });
  if (!id) { render(); return; }
  S.cargando = 'versiones'; render();
  try { S.versiones = (await fn({ accion: 'versiones', marca: Number(S.marca), grupo: Number(id) })).versiones || []; } catch (e) { S.cargando = ''; falla(e); return; }
  S.cargando = ''; render();
}

/** Primero el año: el que se elige filtra las versiones. Si la versión ya elegida no anda para ese año, se borra. */
function elegirAnio(anio) {
  S.anio = anio; S.res = null; S.error = '';
  const v = (S.versiones || []).find((x) => x.ref === S.version);
  if (v && !(v.anios || []).includes(anio)) Object.assign(S, { version: '', anios: null, buscaVer: '' });
  render();
}

/** Los años que ofrece el modelo: los de todas sus versiones (0 km primero, después del más nuevo al más viejo). */
function aniosDelModelo() {
  if (!S.versiones) return null;
  const set = new Set(S.versiones.flatMap((v) => v.anios || []));
  return [...set].sort((x, y) => (x === '0km' ? -1 : y === '0km' ? 1 : Number(y) - Number(x)));
}

/** Las versiones que hay para el año elegido. */
const versionesDelAnio = () => (S.versiones || []).filter((v) => !S.anio || (v.anios || []).includes(S.anio));

/** Al elegir la versión se confirma con InfoAuto que tenga valor para ese año (el listado da solo el rango). */
async function elegirVersion(ref) {
  Object.assign(S, { version: ref, anios: null, res: null, error: '', buscaVer: '' });
  if (!ref) { render(); return; }
  S.cargando = 'anios'; render();
  try { S.anios = (await fn({ accion: 'anios', ref })).anios || []; } catch (e) { S.cargando = ''; falla(e); return; }
  S.cargando = '';
  if (!S.anios.includes(S.anio)) {
    S.error = `Esa versión no se puede financiar para ${etiquetaAnio(S.anio)}. Elegí otra versión u otro año.`;
    S.version = '';
  }
  render();
}

/** Para buscar sin importar mayúsculas ni acentos, y con las palabras en cualquier orden. */
const normal = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function filtrarVersiones(q) {
  const palabras = normal(q).split(/\s+/).filter(Boolean);
  return versionesDelAnio().filter((v) => { const n = normal(v.nombre); return palabras.every((p) => n.includes(p)); });
}
function htmlListaVersiones(q) {
  const xs = filtrarVersiones(q);
  if (!xs.length) return '<p class="combo-vacio">No hay versiones con ese texto.</p>';
  return xs.map((v) => `<button type="button" role="option" data-ver="${esc(v.ref)}" aria-selected="${v.ref === S.version}">${esc(v.nombre)}</button>`).join('');
}
/** Saca de la pantalla lo que venía después del formulario (el crédito anterior), sin redibujar. */
function quitarDespues(el) {
  for (let n = el?.nextElementSibling; n;) { const x = n.nextElementSibling; n.remove(); n = x; }
}
function abrirLista(q) {
  const l = $('#listaVersiones');
  if (!l) return;
  l.innerHTML = htmlListaVersiones(q); l.hidden = false;
  $('#inVersion')?.setAttribute('aria-expanded', 'true');
}
function cerrarLista() {
  const l = $('#listaVersiones');
  if (l) l.hidden = true;
  $('#inVersion')?.setAttribute('aria-expanded', 'false');
}

const nombreDe = (xs, id, k = 'id') => (xs || []).find((x) => String(x[k]) === String(id))?.nombre || '';
const vehiculoElegido = () => [nombreDe(S.marcas, S.marca), nombreDe(S.modelos, S.modelo), nombreDe(S.versiones, S.version, 'ref')].filter(Boolean).join(' ');
const etiquetaAnio = (a) => (a === '0km' ? '0 km' : a);

async function cotizar() {
  if (!S.version || !S.anio || !S.plazo) { S.error = 'Elegí el vehículo, el año y el plazo.'; render(); return; }
  if (S.modo === 'cuota' && !soloNumero(S.cuotaMax)) { S.error = 'Escribí la cuota que puede pagar el cliente.'; render(); $('#inCuotaMax')?.focus(); return; }
  S.cargando = 'cotizar'; S.error = ''; render();
  try {
    S.res = await fn({ accion: 'cotizar', ref: S.version, anio: S.anio, cuotas: S.plazo, monto: soloNumero(S.monto) || undefined, cuota_max: soloNumero(S.cuotaMax) || undefined, vehiculo: vehiculoElegido(), cuit: soloDigitos(S.cuit) });
    S.res.vehiculo = vehiculoElegido();
    // Lo que escribió la agencia, para explicar el resultado.
    S.res.pidio = soloNumero(S.monto) || 0;
    if (MOSTRADOR) { S.mut = { ...S.mut, monto: '', tasa: '', gastos: MUTUAL.gastosIniciales(), gastosAbierto: false, abierto: false, base: S.res }; S.sol.confirmar = false; aplicarMutual(); }
  } catch (e) { S.cargando = ''; S.res = null; falla(e); return; }
  S.cargando = ''; S.verAuto = false; render();
  $('#resultado')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (S.res?.financiable) cargarFoto(S.version);
}

/** La foto de la versión, una vez por versión. Si no hay o falla, el resultado queda sin foto. */
async function cargarFoto(ref) {
  if (S.foto?.ref === ref) return;
  S.foto = { ref, src: null };
  let src = null;
  try { src = (await fn({ accion: 'foto', ref })).foto || null; } catch { src = null; }
  if (S.foto?.ref !== ref || !/^data:image\/(jpeg|png|webp);base64,/.test(String(src || ''))) return;
  S.foto.src = src;
  const f = $('#fotoVehiculo');
  const h = $('#hojaFoto');
  if (h) h.innerHTML = `<img src="${src}" alt="">`;
  if (f) f.innerHTML = `<img src="${src}" alt="Foto del vehículo">`; else render();
}

/** El mensaje de WhatsApp. Sin `r.vehiculo` (simulación rápida) sale igual, sin la línea del vehículo; la leyenda y el
 *  contacto, si la respuesta no los trae, se toman de los parámetros que llegaron al entrar. */
function textoParaComprador(r, extra = '') {
  const leyenda = r.leyenda ?? S.yo?.leyenda, contacto = r.contacto ?? S.yo?.contacto;
  return `Te paso las condiciones del crédito prendario de la Asociación Mutual Bell:\n\n`
    + (r.vehiculo ? `Vehículo: ${r.vehiculo} (${etiquetaAnio(r.anio)})\n` : '')
    + `Monto del crédito: ${plata(r.monto)}\n`
    + `${r.cuotas} cuotas de ${plata(r.cuota)}\n\n`
    + (extra ? `${extra}\n\n` : '')
    + (leyenda ? `${leyenda}\n` : '') + (contacto ? `${contacto}\n` : '') + (S.yo?.agencia && !S.yo.miembro ? `\nAtentamente, ${S.yo.agencia}` : '');
}

// ───────────────────────── «Nuevo crédito» del panel máster ─────────────────────────
/** Rehace el crédito con el monto y la tasa que haya escrito la Mutual (vacío = lo habitual). */
function aplicarMutual() {
  const U = S.mut;
  if (!U.base?.financiable) return;
  const x = MUTUAL.ajustarCredito(U.base, S.ajustes, U);
  U.error = x.error || '';
  if (x.error) return;
  S.res = x.res; Object.assign(U, { tasaUsada: x.tasa, pct: x.pct, avisos: x.avisos });
  S.sol.confirmar = false;
}

function htmlMutual() {
  if (!MOSTRADOR || !S.res?.financiable) return '';
  const U = S.mut;
  return `<section class="card no-imprimir" id="condMutual">
    <details class="plegado" id="mutOtros"${U.abierto || U.avisos.length ? ' open' : ''}><summary>Cambiar el monto o la tasa</summary>
      <div class="grilla">
        <label class="f">Monto del crédito ($)<input id="inMutMonto" inputmode="numeric" autocomplete="off" value="${esc(U.monto)}" placeholder="${esc(Math.round(U.base.monto).toLocaleString('es-AR'))}"></label>
        <label class="f">Tasa mensual (%)<input id="inMutTasa" inputmode="decimal" autocomplete="off" value="${esc(U.tasa)}"></label>
      </div>
      <div class="acciones"><button class="btn" type="button" id="btnMutAplicar">Aplicar</button></div>
    </details>
    <p class="hint m0">Tasa ${pct(U.tasaUsada)} mensual${U.pct ? ` · se presta el ${porcentaje(U.pct)} % del valor` : ''}</p>
    ${U.error ? `<p class="aviso m0" role="alert">${esc(U.error)}</p>` : ''}
    ${U.avisos.map((t) => `<p class="aviso suave mo-fuera m0" role="status"><b>Fuera de lo habitual.</b> ${esc(t)}</p>`).join('')}
  </section>`;
}

/** Los gastos de otorgamiento en «Nuevo crédito», desplegables: sellado y arancel calculados, y los tres que se pueden cambiar. */
function htmlGastosMutual(r) {
  const U = S.mut;
  return `<details class="plegado gastos-det no-imprimir" id="gastosMutual"${U.gastosAbierto ? ' open' : ''}><summary><span>Gastos de otorgamiento (incluidos en las cuotas)</span> <b>${plata(r.gastos_otorgamiento)}</b></summary>
    <table><tbody><tr><td>Sellado</td><td class="num">${plata(r.sellado)}</td></tr><tr><td>Arancel</td><td class="num">${plata(r.arancel)}</td></tr></tbody></table>
    <div class="grilla">${MUTUAL.GASTOS_MUTUAL.map(([k, t]) => `<label class="f">${esc(t)}<input data-gasto="${k}" inputmode="numeric" autocomplete="off" value="${esc(U.gastos?.[k] ?? '')}"></label>`).join('')}</div>
    <div class="acciones"><button class="btn" type="button" id="btnGastosAplicar">Aplicar gastos</button></div>
    <p class="hint m0">El total puede incluir un redondeo.</p>
  </details>`;
}

/** Lo que en la agencia va en otros pasos y acá queda junto a los datos: los documentos, que son opcionales. */
function htmlExtrasMutual() {
  const L = S.sol, xs = L.docs.documentacion || [];
  return `<div class="bloque"><label class="f">Adjuntar documentos (opcional: PDF o fotos)<input type="file" accept="application/pdf,image/*" multiple data-slot="documentacion"></label>
      <p class="hint m0">Sirven para «Leer título y DNI» al armar la prenda. Sin archivos podés aprobar igual.</p>
      ${xs.length ? `<ul class="doc-lista">${xs.map((x, i) => `<li><span class="doc-nombre">${esc(x.nombre)}</span><span class="hint">${tamano(x.file.size)}</span><button class="btn chico" type="button" data-quitar="documentacion" data-i="${i}">Quitar</button></li>`).join('')}</ul>` : ''}</div>`;
}

/** En la Mutual no se piden ingresos: la relación se puede calcular igual, solo para mirar. No se guarda ni frena nada. */
function htmlCalcRelacion() {
  if (!MOSTRADOR || !S.res?.financiable) return '';
  return `<section class="card no-imprimir" id="calcRelacion">
    <details class="plegado" id="relCalc"${S.sol.relAbierto ? ' open' : ''}><summary>¿Querés calcular la relación cuota-ingreso?</summary>
      <div class="bloque"><label class="f">Ingresos mensuales de la persona ($)<input id="inIngresoCalc" inputmode="numeric" autocomplete="off" placeholder="Ej.: 1.500.000" value="${esc(S.sol.ingresoCalc || '')}"></label>
      <div id="resRelCalc">${htmlResultadoCalc()}</div></div>
    </details>
  </section>`;
}

function htmlResultadoCalc() {
  const rel = relacionCuota(S.res.cuota, soloNumero(S.sol.ingresoCalc));
  if (rel === null) return '';
  return `<p class="aviso ${rel > tope() ? '' : 'ok '}relacion m0" role="status">Relación Cuota-Ingreso: ${porcentaje(rel)} %</p>`;
}

function htmlAprobar() {
  const L = S.sol, r = S.res;
  if (!L.confirmar) return `<div class="acciones"><button class="btn primario mo-aprobar" type="button" id="btnAprobar" ${L.preparando ? 'disabled' : ''}>Aprobar crédito</button></div>`;
  return `<div class="aviso suave" role="alert"><p class="m0">¿Aprobar ${plata(r.monto)} en ${r.cuotas} ${r.cuotas === 1 ? 'cuota' : 'cuotas'} de ${plata(r.cuota)} a ${esc(S.bcra.denominacion || cuitLindo(S.bcra.cuit))}?${S.mut.avisos.length ? ' Está fuera de lo habitual.' : ''}</p>
    <div class="acciones"><button class="btn primario" type="button" id="btnAprobarSi" ${L.enviando ? 'disabled' : ''}>${esc(L.enviando ? L.progreso : 'Sí, aprobar crédito')}</button>
    <button class="btn" type="button" id="btnAprobarNo" ${L.enviando ? 'disabled' : ''}>Todavía no</button></div></div>`;
}

/** Primer toque: controla los datos y pide confirmar. */
function pedirAprobacion() {
  aplicarMutual(); // lo escrito en monto o tasa vale aunque no se haya tocado «Aplicar»: la confirmación muestra el resultado
  const L = S.sol, { errores } = revisarSolicitud();
  L.errores = errores; L.error = ''; L.confirmar = !errores.length && !S.mut.error;
  if (S.mut.error) S.mut.abierto = true;
  render();
  if (errores.length) $('#erroresSol')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function aprobarCredito() {
  const L = S.sol, r = S.res, U = S.mut;
  if (L.enviando || L.preparando || !r?.financiable) return;
  // Si el monto o la tasa se cambiaron después de pedir la confirmación, se muestra de nuevo con los números nuevos.
  const antes = `${r.monto}|${U.tasaUsada}`;
  aplicarMutual();
  if (U.error || `${S.res.monto}|${U.tasaUsada}` !== antes) { L.confirmar = false; render(); return; }
  L.confirmar = true;
  const { errores, datos } = revisarSolicitud();
  if (errores.length || U.error) { L.errores = errores; L.confirmar = false; render(); return; }
  L.enviando = true; L.progreso = 'Aprobando…'; L.error = ''; render();
  let id;
  try {
    id = await PANEL.aprobarMostrador({
      cuit: S.bcra.cuit, consulta: S.bcra.consulta, vehiculo: r.vehiculo.slice(0, 200), anio: String(r.anio),
      monto: r.monto, cuotas: r.cuotas, cuota: r.cuota, total: r.total, tasa: U.tasaUsada,
      datos: { ...datos, ...(U.pct ? { pct_valor: U.pct } : {}), ...(r.liquidacion ? { gastos: r.liquidacion } : {}) },
    });
  } catch (e) { L.enviando = false; L.progreso = ''; L.confirmar = false; L.error = PANEL.mensaje(e, 'no se aprobó'); render(); return; }
  const fallaron = [], xs = L.docs.documentacion || [];
  for (const [i, x] of xs.entries()) {
    L.progreso = `Subiendo ${i + 1} de ${xs.length}…`; render();
    try { await PANEL.subirDocMostrador(id, x.file); } catch (e) { console.error(e); fallaron.push(x.nombre); }
  }
  // Queda listo para el próximo cliente y el panel muestra el crédito en Solicitudes.
  Object.assign(S, { cuit: '', bcra: null, bcraError: '', continuo: false, confirmarOtro: false, res: null, foto: null, monto: '', cuotaMax: '', modo: 'monto', verBcra: false, verAuto: false, marca: '', modelos: null, modelo: '', versiones: null, version: '', anios: null, anio: '', buscaVer: '', error: '', sol: nuevaSol() });
  render();
  avisarAprobado(fallaron);
}

// ───────────────────────── Simulación rápida ─────────────────────────
// Solo para la cuenta de prueba de la persona («PROPIO», migración 0036): capital, cuotas, tasa y gastos a mano,
// sin CUIT ni vehículo. La función la rechaza para cualquier otra agencia.
const GASTOS_RAPIDA = [
  ['sellado', 'Sellado', '%'], ['arancel', 'Arancel del Registro', '%'], ['arancelMin', 'Arancel mínimo', '$'],
  ['contratos', 'Contratos', '$'], ['envio', 'Envío', '$'],
  ['seguro', 'Seguro (por cuota, sobre el capital)', '%'], ['administrativos', 'Gastos administrativos (por cuota)', '$'],
  ['cuotaSocial', 'Cuota social (por cuota)', '$'], ['igr', 'IGR (sobre los intereses)', '%'],
];
// Los que se reparten en las cuotas van plegados (pedido de la persona del 19/11/2026); se tocan poco.
// Se calcula igual con el valor de los parámetros, pero no se muestra (pedido de la persona, 19/11/2026).
const GASTOS_OCULTOS = ['arancelMin'];
const GASTOS_PLEGADOS = ['seguro', 'administrativos', 'cuotaSocial', 'igr'];
// Al lado de estos porcentajes, el monto que dio la última simulación.
const CON_MONTO = ['sellado', 'arancel'];
/** Número escrito a la argentina («1.500.000», «1,2») → número. */
const numAR = (x) => Number(String(x ?? '').trim().replace(/\./g, '').replace(',', '.')) || 0;
const escribirAR = (n, dec = 2) => (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: dec });

function nuevaRapida() {
  const R = S.yo?.rapida || {}, g = R.gastos || {};
  return {
    capital: '', cuotas: String(S.yo?.plazos?.[S.yo.plazos.length - 1] || 12), tasa: escribirAR(R.tasa ?? 5),
    g: Object.fromEntries(GASTOS_RAPIDA.map(([k]) => [k, escribirAR(g[k] ?? 0)])),
    res: null, error: '', cargando: false, otros: false,
  };
}

async function simularRapida() {
  const R = S.rap, capital = numAR(R.capital), cuotas = Math.trunc(numAR(R.cuotas));
  if (!(capital > 0)) { R.error = 'Escribí el capital.'; render(); return; }
  if (!(cuotas >= 1 && cuotas <= 120)) { R.error = 'Las cuotas tienen que ser de 1 a 120.'; render(); return; }
  R.cargando = true; R.error = ''; render();
  try {
    // Sin la pantalla completa solo viajan capital y cuotas: la tasa y los gastos los pone la Mutual.
    R.res = await fn(S.yo?.rapida?.completa ? { accion: 'rapida', capital, cuotas, tasa: numAR(R.tasa), gastos: Object.fromEntries(GASTOS_RAPIDA.map(([k]) => [k, numAR(R.g[k])])) } : { accion: 'rapida', capital, cuotas });
  } catch (e) { R.cargando = false; R.res = null; R.error = e?.message || 'No se pudo calcular.'; render(); return; }
  R.cargando = false; render();
  $('#resultado')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// El mismo mensaje que el del cotizador, sin la línea del vehículo y con lo que hay que mandar para avanzar
// (pedidos de la persona, 19/11/2026; el texto es el suyo).
const DOCS_RAPIDA = `Recordá que para avanzar en tu crédito debes enviarnos por acá:
1) Foto de DNI (ambos lados)
2) Foto de un impuesto o Servicio para constatar el domicilio
3) A) En caso de ser empleado en relación de dependencia: Últimos 3 recibos de sueldo.
    B) En caso de ser Monotributista: Constancia de Inscripción y últimos 3 pagos.
    C) En caso de ser Responsable Inscripto: Constancia de Inscripción, últimas 3 DDJJ de IVA y última DDJJ de Ganancias.
4) Título del automotor.
5) Estado civil; en caso de ser casado/a: menciona el lugar y fecha de matrimonio
6) Nro. de celular
7) CBU dónde se va a depositar el crédito`;
const textoRapida = (r) => textoParaComprador({ ...r, vehiculo: '' }, DOCS_RAPIDA);

function vistaRapida() {
  const R = S.rap ||= nuevaRapida(), r = R.res;
  const campo = (id, etq, val, pista = '', monto = null) => {
    const input = `<input data-rap="${id}" inputmode="decimal" autocomplete="off" value="${esc(val)}"${pista ? ` placeholder="${esc(pista)}"` : ''}>`;
    return `<label class="f">${esc(etq)}${monto == null ? input : `<span class="con-monto">${input}<span class="monto-calc" title="Monto según la última simulación">${monto === '' ? '' : `= ${plata(monto)}`}</span></span>`}</label>`;
  };
  const gasto = ([k, etq, u]) => campo(`g.${k}`, `${etq} (${u})`, R.g[k], '', CON_MONTO.includes(k) ? (r ? r[k] ?? '' : '') : null);
  const visibles = GASTOS_RAPIDA.filter(([k]) => !GASTOS_PLEGADOS.includes(k) && !GASTOS_OCULTOS.includes(k)), plegados = GASTOS_RAPIDA.filter(([k]) => GASTOS_PLEGADOS.includes(k));
  // Pedido del 25/11/2026: salvo las agencias con `completa`, solo se escriben capital y cuotas (tasa y gastos los pone la Mutual).
  const completa = S.yo?.rapida?.completa === true;
  const form = `<section class="card no-imprimir">
    <div class="card-cab"><h2>Simulación rápida</h2></div>
    <p class="hint">${completa ? 'Sin CUIT ni vehículo: escribí el capital, las cuotas, la tasa y los gastos. Solo para tu cuenta.' : 'Sin CUIT ni vehículo: escribí el capital y las cuotas.'}</p>
    <div class="grilla">
      ${campo('capital', 'Capital ($)', R.capital, 'Ej.: 5.000.000')}
      ${campo('cuotas', 'Cantidad de cuotas', R.cuotas)}
      ${completa ? campo('tasa', 'Tasa mensual (%)', R.tasa) : ''}
    </div>
    ${completa ? `<h3>Gastos</h3>
    <div class="grilla">${visibles.map(gasto).join('')}</div>
    <details class="plegado" id="rapOtros"${R.otros ? ' open' : ''}>
      <summary>Gastos que se reparten en las cuotas <span class="hint">(seguro ${esc(R.g.seguro)} %, administrativos $ ${esc(R.g.administrativos)}, cuota social $ ${esc(R.g.cuotaSocial)}, IGR ${esc(R.g.igr)} %)</span></summary>
      <div class="grilla">${plegados.map(gasto).join('')}</div>
    </details>` : ''}
    ${R.error ? `<p class="aviso m0" role="alert">${esc(R.error)}</p>` : ''}
    <div class="acciones">
      <button class="btn primario" type="button" id="btnRapida" ${R.cargando ? 'disabled' : ''}>${R.cargando ? 'Calculando…' : 'Simular'}</button>
      ${completa ? '<button class="btn" type="button" id="btnRapidaReset">Volver a los valores de la Mutual</button>' : ''}
    </div>
  </section>`;
  if (!r) return form;
  return form + `<section class="card resultado ticket" id="resultado">
    <div class="cuota-grande tk-cifra">Crédito de <b>${plata(r.monto)}</b> en ${r.cuotas} ${r.cuotas === 1 ? 'cuota' : 'cuotas'} de <b>${plata(r.cuota)}</b></div>
    <table><tbody>
      <tr><td>Total a pagar</td><td class="num">${plata(r.total)}</td></tr>
      <tr><td>Gastos de otorgamiento (incluidos en las cuotas)</td><td class="num">${plata(r.gastos_otorgamiento)}</td></tr>
    </tbody></table>
    ${teclasDePlazo(r, 'data-plazorap', 'Elegí el plazo', R.cargando)}
    ${r.tasa == null ? '' : `<p class="leyenda tasas m0">Tasa mensual ${pct(r.tasa)}. No incluye IVA.</p>`}
    ${hojaImprimir(r, '')}
    <div class="acciones no-imprimir">
      <button class="btn" type="button" id="btnWhatsappRapida">${iconoWa}Enviar por WhatsApp</button>
      <button class="btn" type="button" id="btnImprimir">Imprimir</button>
    </div>
  </section>`;
}

// ───────────────────────── Pantallas ─────────────────────────
function vistaIngreso() {
  return `<section class="card ingreso">
    <h2>Ingresá con tu usuario</h2>
    <p class="hint m0">El usuario y la contraseña te los da la Asociación Mutual Bell.</p>
    <form id="fIngreso" class="grilla" novalidate>
      <label class="f ancho">Email<input name="email" type="email" autocomplete="username" required></label>
      <div class="f ancho"><label for="clave">Contraseña</label><span class="clave-caja"><input id="clave" name="clave" type="password" autocomplete="current-password" autocorrect="off" autocapitalize="none" spellcheck="false" required><button type="button" class="ojo" aria-label="Mostrar la contraseña" aria-pressed="false"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path class="tachado" d="M4 4l16 16"/></svg></button></span></div>
      ${S.error ? `<p class="aviso ancho m0" role="alert">${esc(S.error)}</p>` : ''}
      <div class="ancho"><button class="btn primario" type="submit" ${S.ocupado ? 'disabled' : ''}>${S.ocupado ? 'Ingresando…' : 'Ingresar'}</button></div>
    </form>
    <p class="hint m0">¿Olvidaste la contraseña? Pedile a la Mutual que te la restablezca.</p>
  </section>`;
}

function vistaClave() {
  return `<section class="card ingreso">
    <h2>Elegí tu contraseña</h2>
    <p class="hint m0">Es la primera vez que entrás: reemplazá la contraseña provisoria por una tuya (al menos 10 caracteres).</p>
    <form id="fClave" class="grilla" novalidate>
      <label class="f ancho">Contraseña nueva<input name="a" type="password" autocomplete="new-password" minlength="10" required></label>
      <label class="f ancho">Repetila<input name="b" type="password" autocomplete="new-password" minlength="10" required></label>
      ${S.error ? `<p class="aviso ancho m0" role="alert">${esc(S.error)}</p>` : ''}
      <div class="ancho"><button class="btn primario" type="submit" ${S.ocupado ? 'disabled' : ''}>${S.ocupado ? 'Guardando…' : 'Guardar contraseña'}</button></div>
    </form>
  </section>`;
}

function selector(id, etiqueta, xs, valor, clave, cargando, deshabilitado) {
  const vacio = cargando ? 'Cargando…' : deshabilitado ? '—' : `Elegí ${etiqueta.toLowerCase()}`;
  return `<label class="f">${esc(etiqueta)}<select id="${id}" ${!xs || cargando || deshabilitado ? 'disabled' : ''}>
    <option value="">${esc(vacio)}</option>${(xs || []).map((x) => `<option value="${esc(x[clave])}"${String(x[clave]) === String(valor) ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>`;
}

/** La versión: un campo donde se escribe para buscar y, debajo, la lista que se va achicando. */
function buscadorVersion() {
  const c = S.cargando, sinAnio = !S.anio, cargando = c === 'versiones' || c === 'anios';
  const valor = S.version ? nombreDe(S.versiones, S.version, 'ref') : S.buscaVer;
  const ph = c === 'versiones' ? 'Cargando…' : c === 'anios' ? 'Confirmando…' : !S.modelo ? '—' : sinAnio ? 'Primero elegí el año' : 'Escribí para buscar (ej.: SRX 4x4)';
  return `<div class="f combo">Versión
    <input id="inVersion" type="search" role="combobox" aria-expanded="false" aria-controls="listaVersiones" autocomplete="off" autocorrect="off" spellcheck="false"
      placeholder="${esc(ph)}" value="${esc(valor)}" ${!S.versiones || sinAnio || cargando ? 'disabled' : ''}>
    <div id="listaVersiones" class="combo-lista" role="listbox" hidden></div>
  </div>`;
}

function vistaCliente() {
  const B = S.bcra, c = S.cargando;
  if (!B) {
    return `<section class="card no-imprimir">
      <div class="card-cab"><h2 class="paso"><b>1</b><i> · </i>El cliente</h2>${S.yo.miembro && !MOSTRADOR ? '<span class="etq">Vista previa de la Mutual · no se registra</span>' : ''}</div>
      <form id="fCliente" class="grilla" novalidate>
        <p class="ancho m0 entrada">Primero, ¿a quién le prestamos?</p>
        <div class="ancho patente ${estadoCuit(S.cuit).clase}">
          <label for="inCuit">CUIT o CUIL del cliente</label>
          <input id="inCuit" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="20-12345678-6" aria-describedby="estadoCuit" value="${esc(S.cuit)}">
        </div>
        <p class="ancho m0 estado-cuit ${estadoCuit(S.cuit).clase}" id="estadoCuit" role="status">${estadoCuit(S.cuit).texto}</p>
        ${S.bcraError ? `<p class="aviso ancho m0" role="alert">${esc(S.bcraError)}</p>` : ''}
        <div class="ancho acciones"><button class="btn primario" type="submit" ${c === 'bcra' ? 'disabled' : ''}>${c === 'bcra' ? 'Consultando…' : 'Consultar BCRA'}</button></div>
      </form>
      <p class="hint m0">Se consulta la Central de Deudores del BCRA. Hacelo con el consentimiento del cliente y solo para evaluar este crédito.</p>
    </section>`;
  }
  const sem = SEMAFORO[B.semaforo] || SEMAFORO.sin_datos;
  if (S.continuo) {
    // Paso ya hecho: un renglón (pedido de la persona, 23/12/2026). El detalle del BCRA queda a un toque.
    return `<section class="card semaforo hecho-paso no-imprimir s-${esc(B.semaforo)}">
      <div class="hecho-fila"><span class="sem-luz" aria-hidden="true"></span>
        <div class="hecho-dato"><b>${esc(B.denominacion || 'Sin nombre informado')}</b><span class="hint"><span class="mono">${esc(cuitLindo(B.cuit))}</span> · BCRA: ${esc(sem.color.toLowerCase())}${['amarillo', 'rojo', 'sin_datos'].includes(B.semaforo) ? ' · sujeto a revisión' : ''}</span></div>
        <button class="btn chico" type="button" id="btnOtroCliente">${S.confirmarOtro ? 'Sí, empezar con otro' : S.sol.enviada ? 'Otro cliente' : 'Cambiar'}</button></div>
      ${S.confirmarOtro ? '<p class="aviso suave m0">Se borra todo lo que cargaste de este cliente (datos y documentos). Tocá de nuevo para confirmarlo.</p>' : ''}
      <button class="enlace" type="button" id="btnVerBcra" aria-expanded="${S.verBcra}">${S.verBcra ? 'Ocultar la situación en el BCRA' : 'Ver la situación en el BCRA'}</button>
      ${S.verBcra ? `<p class="hint m0">BCRA: ${esc(sem.color.toLowerCase())}, ${esc(sem.texto)}</p>${resumenBCRA(B)}` : ''}
    </section>`;
  }
  // «Otro cliente» va fuera del recuadro, para que el espacio de la derecha sea el resumen del BCRA.
  return `<div class="otro-cliente no-imprimir">
      ${S.confirmarOtro ? '<span class="aviso suave m0">Se borra todo lo que cargaste de este cliente (datos y documentos). Tocá de nuevo para confirmarlo.</span>' : ''}
      <button class="btn chico" type="button" id="btnOtroCliente">${S.confirmarOtro ? 'Sí, empezar con otro' : 'Otro cliente'}</button>
    </div>
    <section class="card semaforo no-imprimir s-${esc(B.semaforo)}">
    <div class="cliente-cols">
      <div class="cliente-izq">
        <h2>1 · El cliente</h2>
        <div class="sem-fila"><span class="sem-luz" aria-hidden="true"></span><div><b class="sem-nombre">${esc(sem.accion)}</b><div>${esc(B.denominacion || 'Sin nombre informado')}</div><div class="hint mono">${esc(cuitLindo(B.cuit))}</div></div></div>
        <p class="hint m0">BCRA: ${esc(sem.color.toLowerCase())}, ${esc(sem.texto)}</p>
        ${sem.sigue ? `<div class="acciones no-imprimir"><button class="btn primario" type="button" id="btnContinuar">${esc(sem.accion)}</button></div>` : ''}
      </div>
      ${resumenBCRA(B)}
    </div>
  </section>`;
}

const SITUACION = { 0: 'Sin dato', 1: '1 · Normal', 2: '2 · Riesgo bajo', 3: '3 · Riesgo medio', 4: '4 · Riesgo alto', 5: '5 · Irrecuperable', 6: '6 · Irrec. técnica' };

/** El resumen de la Central de Deudores: con qué entidades opera, su situación y la deuda informada (último período). */
function resumenBCRA(B) {
  const bancos = Array.isArray(B.bancos) ? B.bancos : null;
  if (!bancos || B.sin_consulta) return ''; // respuesta de una versión anterior de la función
  const per = /^\d{6}$/.test(B.periodo || '') ? `${B.periodo.slice(4, 6)}/${B.periodo.slice(0, 4)}` : '';
  if (!bancos.length) {
    return `<aside class="bcra-res"><h3>Situación en el BCRA</h3><p class="hint m0">No tiene deudas informadas en el sistema financiero${per ? ` (${esc(per)})` : ''}.</p></aside>`;
  }
  const filas = bancos.map((b) => `<tr><td>${esc(b.entidad)}</td><td><span class="sit sit-${Math.min(Number(b.situacion) || 0, 3)}">${esc(SITUACION[b.situacion] || b.situacion)}</span></td><td class="num">${esc(plata(b.monto))}</td></tr>`).join('');
  return `<aside class="bcra-res">
    <h3>Situación en el BCRA</h3>
    <div class="bcra-tabla"><table>
      <thead><tr><th>Entidad</th><th>Situación</th><th class="num">Deuda</th></tr></thead>
      <tbody>${filas}</tbody>
      <tfoot><tr><td colspan="2">Total · ${bancos.length === 1 ? '1 entidad' : `${bancos.length} entidades`}</td><td class="num">${esc(plata(B.deuda_total))}</td></tr></tfoot>
    </table></div>
    <p class="hint m0">Central de Deudores${per ? `, período ${esc(per)}` : ''}.</p>
  </aside>`;
}

function vistaCotizar() {
  const Y = S.yo;
  if (!Y.habilitado && !Y.miembro) return `<section class="card"><h2>El cotizador todavía no está habilitado</h2><p class="hint m0">Consultá con la Asociación Mutual Bell.</p></section>`;
  if (!S.bcra || !S.continuo) return vistaCliente();
  const c = S.cargando;
  const delModelo = aniosDelModelo();
  const anios = delModelo ? delModelo.map((a) => ({ id: a, nombre: etiquetaAnio(a) })) : null;
  const sinAnios = delModelo && S.versiones.length && !delModelo.length;
  const plazos = Y.plazos || [];
  const plazo = plazos.length > 6
    ? `<label class="f">Cuotas<select id="selPlazo">${plazos.map((n) => `<option value="${n}"${n === S.plazo ? ' selected' : ''}>${n} ${n === 1 ? 'cuota' : 'cuotas'}</option>`).join('')}</select></label>`
    : `<div class="f ancho">Plazo<div class="plazos" role="group" aria-label="Cantidad de cuotas">${plazos.map((n) => `<button type="button" data-plazo="${n}" aria-pressed="${n === S.plazo}">${n} cuotas</button>`).join('')}</div></div>`;
  const form = `<section class="card no-imprimir">
    <div class="card-cab"><h2>2 · El vehículo y el crédito</h2></div>
    <div class="grilla">
      ${selector('selMarca', 'Marca', S.marcas, S.marca, 'id', c === 'marcas', false)}
      ${selector('selModelo', 'Modelo', S.modelos, S.modelo, 'id', c === 'modelos', !S.marca)}
      ${selector('selAnio', 'Año', anios, S.anio, 'id', c === 'versiones', !S.modelo)}
      ${buscadorVersion()}
      ${sinAnios ? '<p class="aviso suave ancho m0">Este modelo no tiene años para financiar. Probá con otro.</p>' : ''}
      ${S.anio && S.versiones && !versionesDelAnio().length ? '<p class="aviso suave ancho m0">No hay versiones para ese año.</p>' : ''}
      ${S.modelos && !S.modelos.length ? '<p class="aviso suave ancho m0">Esta marca no tiene modelos para financiar.</p>' : ''}
      ${plazo}
      <div class="f ancho">¿Qué querés indicar?<div class="opciones2" role="radiogroup" aria-label="Qué querés indicar">
        <button type="button" role="radio" data-modo="monto" aria-checked="${S.modo === 'monto'}">Por monto</button>
        <button type="button" role="radio" data-modo="cuota" aria-checked="${S.modo === 'cuota'}">Por cuota</button></div></div>
      ${S.modo === 'monto' ? `<label class="f ancho">Monto solicitado<input id="inMonto" inputmode="numeric" autocomplete="off" value="${esc(S.monto)}"><small class="ayuda-monto">Si dejas este espacio vacío se hará la simulación por el máximo permitido</small></label>`
    : `<label class="f ancho">Cuota que puede pagar el cliente (hasta)<input id="inCuotaMax" inputmode="numeric" autocomplete="off" value="${esc(S.cuotaMax)}"><small class="ayuda-monto">Te decimos hasta qué monto llega con esa cuota, en cada plazo</small></label>`}
    </div>
    ${S.error ? `<p class="aviso m0" role="alert">${esc(S.error)}</p>` : ''}
    <div class="acciones"><button class="btn primario" type="button" id="btnCotizar" ${!S.version || !S.anio || c ? 'disabled' : ''}>${c === 'cotizar' ? 'Calculando…' : 'Ver crédito'}</button></div>
  </section>`;
  // Con la solicitud en marcha, el vehículo ya elegido queda en un renglón (en el panel, el formulario sigue siempre a la vista).
  const elegido = `<section class="card hecho-paso no-imprimir"><div class="hecho-fila"><span class="hecho-ok" aria-hidden="true">✓</span>
    <div class="hecho-dato"><b>${esc(S.res?.vehiculo || '')}</b><span class="hint">${esc(etiquetaAnio(S.res?.anio))}</span></div>
    <button class="btn chico" type="button" id="btnCambiarAuto">Cambiar</button></div></section>`;
  const plegado = !MOSTRADOR && S.sol.abierta && S.res?.financiable && !S.verAuto && !S.error && !c;
  return vistaCliente() + (plegado ? elegido : form) + (S.res ? vistaResultado(S.res) + htmlMutual() + htmlCalcRelacion() + vistaSolicitud() : '');
}

/** De todos los plazos, los que se muestran en la tabla: el elegido, el más largo y los "redondos". */
function opcionesVisibles(r) {
  const xs = r.opciones || [];
  if (xs.length <= 6) return xs;
  const max = xs[xs.length - 1]?.cuotas;
  return xs.filter((o) => o.cuotas === r.cuotas || o.cuotas === max || [3, 6, 9, 12, 18, 24, 36, 48, 60].includes(o.cuotas));
}

/** «Elegí el plazo»: cada tecla muestra su cuota. La elegida es la del crédito de arriba. */
function teclasDePlazo(r, atributo, titulo, ocupado) {
  const xs = opcionesVisibles(r);
  if (!xs.length) return '';
  return `<div class="elegir-plazo no-imprimir"><h3>${titulo}</h3><div class="teclas-plazo" role="group" aria-label="${titulo}">${xs.map((o) => `<button type="button" ${atributo}="${o.cuotas}" aria-pressed="${o.cuotas === r.cuotas}" ${ocupado ? 'disabled' : ''}><b>${o.cuotas}</b> ${o.cuotas === 1 ? 'cuota' : 'cuotas'} <small>${plata(o.cuota)}</small>${r.cuota_max && o.monto ? `<small>Monto ${plata(o.monto)}</small>` : ''}</button>`).join('')}</div></div>`;
}

/** Al pie del crédito: el botón para seguir con la solicitud, o el aviso de que ya se envió. */
function vistaAvanzar() {
  const L = S.sol;
  if (L.enviada && L.sinCliente) return '<p class="aviso m0" role="alert">Solicitud enviada, pero no se pudieron sumar los documentos que subió el cliente. Avisale a la Mutual.</p>';
  if (L.enviada) return `<p class="aviso ok m0" role="status">Solicitud enviada a la Mutual, con toda la documentación. Vas a ver la respuesta en «Mis solicitudes».</p>${htmlAvisos(true)}`;
  if (L.abierta) return '';
  if (S.yo?.solo_cotiza) return ''; // «solo cotiza» (pedido del 07/12/2026): cliente y crédito, sin solicitud
  return `<div class="solicitar no-imprimir">
    <h3>¿El cliente quiere avanzar?</h3>
    ${S.bcra?.sin_consulta ? '<p class="hint m0 no-imprimir">Sin consulta al BCRA no se puede continuar con la solicitud.</p>' : '<div class="acciones"><button class="btn primario" type="button" id="btnAvanzar">Continuar con la solicitud</button></div>'}
  </div>`;
}

function htmlRelacion() {
  const rel = relacionActual(), max = tope();
  if (rel === null) return '';
  // En verde hasta el tope (45 %, se cambia en Parámetros) y en rojo si lo supera (pedido de la persona, 27/11/2026).
  const resultado = `<p class="aviso ${rel > max ? '' : 'ok '}relacion m0" role="${rel > max ? 'alert' : 'status'}">Relación Cuota-Ingreso: ${porcentaje(rel)} %</p>`;
  if (rel > max) return resultado;
  const A = S.sol.asociado;
  const asociado = S.sol.categoria ? `<div class="f">${juridica() ? '¿La empresa es asociada a la Mutual?' : '¿El cliente es asociado a la Mutual?'}<div class="opciones2" role="radiogroup" aria-label="Asociado a la Mutual">
      <button type="button" role="radio" data-asociado="si" aria-checked="${A === 'si'}">Sí</button>
      <button type="button" role="radio" data-asociado="no" aria-checked="${A === 'no'}">No</button></div></div>
    ${juridica() && A === 'no' ? `<p class="hint m0">Como no es asociada, además hay que adjuntar: ${DOCS_NO_ASOCIADA.map((t) => t.charAt(0).toLowerCase() + t.slice(1)).join(', ')}.</p>` : ''}` : '';
  return `${resultado}
    ${juridica() ? '' : `<div class="f">¿Cómo obtiene sus ingresos?<div class="categorias" role="radiogroup" aria-label="Cómo obtiene sus ingresos">${Object.entries(CATEGORIAS)
      .map(([k, t], i) => `<button type="button" role="radio" data-categoria="${k}" aria-checked="${S.sol.categoria === k}"><span class="num-cat">${i + 1}</span>${esc(t)}</button>`).join('')}</div></div>`}
    ${!juridica() && S.sol.categoria === 'monotributo' ? `<div class="f">¿En qué categoría del monotributo está? <span class="hint">(la figura en su constancia de inscripción: de la A a la K)</span><div class="opciones2 letras" role="radiogroup" aria-label="Categoría del monotributo">${MONOTRIBUTO_CATEGORIAS
      .map((c) => `<button type="button" role="radio" data-monocat="${c}" aria-checked="${S.sol.monotributo === c}">${c}</button>`).join('')}</div></div>` : ''}
    ${asociado}`;
}

/** Lista que tilda la propia agencia a medida que sube cada documento. No mira los archivos ni se guarda: es solo una ayuda para no olvidarse. */
const INGRESOS_LISTA = {
  dependencia: ['Recibos de sueldo'],
  monotributo: ['Constancia de inscripción', 'Últimos pagos del monotributo'],
  inscripto: ['Constancia de inscripción', 'DDJJ de IVA (últimas 3) y de Ganancias (la última)'],
};

/** Con el checklist automático: el estado de cada ítem según lo que se leyó de los archivos ({k: {estado, detalle}}); null si no está activo. */
function estadosAuto(L) {
  if (!S.yo?.clasificar_docs || MOSTRADOR) return null;
  const archivos = (L.docs.documentacion || []).filter((x) => Array.isArray(x.docs)).map((x) => ({ nombre: x.nombre, docs: x.docs }));
  const sol = { categoria: L.categoria, anio: S.anio, datos: { persona: juridica() ? 'juridica' : '', asociado: asociadoDe(L) } };
  const out = {};
  for (const e of evaluarControl(sol, { archivos }, null, null)) out[e.k] = { estado: e.estado, detalle: e.detalle };
  return out;
}

/** Lo que se manda como checklist: lo que la agencia tildó o, con el automático, lo que se leyó (lo corregido a mano manda). */
function checklistFinal(L) {
  const auto = estadosAuto(L);
  if (!auto) return { ...(L.chk || {}) };
  const out = {};
  for (const k of Object.keys(auto)) out[k] = L.chkMan && k in L.chkMan ? L.chkMan[k] : auto[k].estado === 'ok';
  return out;
}

function checklistArchivos(L) {
  const auto = estadosAuto(L);
  const leyendo = (L.docs.documentacion || []).some((x) => x.leyendo), sinLeer = (L.docs.documentacion || []).some((x) => x.sinLeer);
  const item = (k, texto) => {
    if (auto) {
      const a = auto[k] || { estado: 'falta', detalle: '' }, man = L.chkMan && k in L.chkMan;
      const ok = man ? L.chkMan[k] : a.estado === 'ok';
      const ico = man ? (ok ? '✅' : '❌') : a.estado === 'ok' ? '✅' : (a.estado === 'parcial' || a.estado === 'revisar') ? '🟡' : '❌';
      const nota = man ? 'marcado a mano' : a.detalle;
      return `<button class="chk-item" type="button" data-chk="${k}" aria-pressed="${ok}"><span class="chk" aria-hidden="true">${ico}</span><span>${esc(texto)}${nota ? ` <span class="hint">${esc(nota)}</span>` : ''}</span></button>`;
    }
    const ok = !!L.chk?.[k];
    return `<button class="chk-item" type="button" data-chk="${k}" aria-pressed="${ok}"><span class="chk" aria-hidden="true">${ok ? '✅' : '❌'}</span><span>${esc(texto)}</span></button>`; };
  const ingresos = (INGRESOS_LISTA[L.categoria] || []).map((t, i) => item(`ing${i}`, t)).join('');
  return `<div class="checklist"><p class="m0"><b>Checklist</b> <span class="hint">${auto ? `Se tilda solo al leer tus archivos${leyendo ? ' (leyendo…)' : ''}. Si algo está mal, tocalo para corregirlo. No impide enviar.` : 'Tocá cada ítem cuando ya lo hayas subido. No impide enviar.'}</span></p>${auto && sinLeer ? '<p class="hint m0">Algún archivo no se pudo leer: tocá a mano el ítem que corresponda.</p>' : ''}
    <div class="checklist-lista">${item('dni', juridica() ? 'DNI del representante, ambos lados' : 'DNI, ambos lados')}${item('servicio', juridica() ? 'Impuesto o servicio (sede social)' : 'Impuesto o servicio (domicilio)')}${ingresos}${item('titulo', 'Título del automotor')}${juridica() && asociadoDe(L) === false ? DOCS_NO_ASOCIADA.map((t, i) => item(['estatuto', 'acta', 'balance', 'dni_socios'][i], t)).join('') : ''}</div></div>`;
}

/** Botones para sacar la foto de cada documento directamente con la cámara (en la compu abren el selector de archivos). */
function htmlCamara(xs) {
  const botones = tiposFoto(S.sol.categoria).map((t) => {
    const n = xs.filter((x) => x.tipo === t.k).length;
    return `<label class="camara-btn ${n ? 'hecho' : ''}"><span class="camara-ico" aria-hidden="true">${n ? '✅' : '📷'}</span><span>${esc(t.t)}${n > 1 ? ` (${n})` : ''}</span><input class="oculto" type="file" accept="image/*" capture="environment" data-camara="${t.k}" aria-label="Sacar foto: ${esc(t.t)}"></label>`;
  }).join('');
  return `<div class="camara"><p class="opcion-t m0">Opción 2 · Sacale fotos</p><p class="hint m0">Tocá el botón del documento, sacale la foto y queda cargada. Si necesitás más fotos del mismo documento (por ejemplo, varios recibos), tocá el botón otra vez.</p>
    <div class="camara-grid">${botones}</div>
    </div>`;
}

/** El recuadro donde la agencia suelta o elige todos los archivos juntos. */
function casillero(slot) {
  const L = S.sol, d = DOCS[slot], xs = L.docs[slot] || [];
  const lleno = xs.length >= d.max;
  const etq = xs.length ? `<span class="etq ok">${xs.length} ${xs.length === 1 ? 'archivo' : 'archivos'}</span>` : '<span class="etq">Sin adjuntar</span>';
  return `<div class="doc" id="doc-${slot}">
    <div class="card-cab"><h3 class="doc-titulo">${esc(d.titulo)}</h3>${etq}</div>
    ${lleno || L.enviando ? '' : `<div class="opcion"><p class="opcion-t m0">Opción 1 · Adjuntá o arrastrá los archivos aquí</p>
    <p class="hint m0">Si ya tenés las fotos o los PDF guardados, tocá + Elegir archivos (podés elegir varios a la vez) o arrastralos hasta acá. Cada archivo puede pesar hasta 10 MB (las fotos se achican solas).</p>
    <label class="canasta" data-canasta="${slot}"><span class="canasta-t">Arrastrá los archivos acá</span><span class="canasta-btn" aria-hidden="true">+ Elegir archivos</span><input class="oculto" type="file" accept="application/pdf,image/*" multiple data-slot="${slot}"></label></div>`}
    ${lleno || L.enviando ? '' : htmlCamara(xs)}
    ${L.enviando ? '' : htmlLink()}
    ${lleno ? `<p class="hint m0">Llegaste al máximo de ${d.max} archivos.</p>` : ''}
    ${xs.length ? `<ul class="doc-lista">${xs.map((x, i) => `<li><span class="doc-nombre">${esc(x.nombre)}</span><span class="hint">${tamano(x.file.size)}</span><button class="btn chico" type="button" data-quitar="${slot}" data-i="${i}" ${L.enviando ? 'disabled' : ''}>Quitar</button></li>`).join('')}</ul>` : ''}
  </div>`;
}

function vistaSolicitud() {
  const L = S.sol, r = S.res;
  if (!L.abierta || L.enviada || !r?.financiable) return '';
  let html = MOSTRADOR ? '' : `<section class="card no-imprimir" id="pasoIngresos"><h2>3 · Ingresos</h2>
    ${juridica() ? '<p class="hint m0">Es una persona jurídica: sus ingresos se presentan como responsable inscripto.</p>' : `<div class="f">¿Tiene ingresos demostrables?<div class="opciones2" role="radiogroup" aria-label="Ingresos demostrables">
      <button type="button" role="radio" data-ingresos="si" aria-checked="${L.ingresos === true}">Sí</button>
      <button type="button" role="radio" data-ingresos="no" aria-checked="${L.ingresos === false}">No</button></div></div>`}`;
  if (!MOSTRADOR && L.ingresos === false) html += '<p class="aviso m0" role="alert">Sin ingresos demostrables no se puede avanzar con la solicitud.</p>';
  if (!MOSTRADOR && L.ingresos === true) {
    html += `<label class="f">Ingreso mensual aproximado ($)<input id="inIngreso" inputmode="numeric" autocomplete="off" placeholder="Ej.: 1.500.000" value="${esc(L.ingreso)}"></label>
      <div id="bloqueRelacion" class="bloque">${htmlRelacion()}</div>`;
  }
  if (!MOSTRADOR) {
    html += '</section>';
    if (!relacionOk() || !L.categoria) return html;
  }

  const v = (k) => esc(L[k] ?? '');
  const dniCuit = dniDelCuit(S.bcra?.cuit), dni = soloDigitos(L.dni);
  if (!MOSTRADOR) html += `<section class="card no-imprimir"><h2>4 · Documentación</h2>
    ${casillero('documentacion')}
    ${checklistArchivos(L)}
  </section>`;
  html += `<section class="card no-imprimir" id="pasoDatos"><h2>${MOSTRADOR ? 3 : 5} · Datos del cliente</h2>
    <div class="bloque"><label class="f">Empleo, profesión o actividad (opcional)<input data-campo="actividad" autocomplete="off" maxlength="200" placeholder="Ej.: empleado de comercio en Supermercado X; docente; productor agropecuario" value="${v('actividad')}"></label></div>
    ${juridica() ? `
    <div class="bloque"><div class="f">Razón social<div class="dato">${esc(S.bcra?.denominacion || S.bcra?.cuit || '')}</div></div>
      <div class="hint m0"><b>Quien representa a la empresa</b></div><div class="grilla">
      <label class="f">Apellido y nombre<input data-campo="representante_nombre" autocomplete="off" maxlength="200" value="${v('representante_nombre')}"></label>
      <label class="f">DNI<input data-campo="representante_dni" inputmode="numeric" autocomplete="off" maxlength="12" value="${v('representante_dni')}"></label>
      <label class="f ancho">Cargo<input data-campo="representante_cargo" autocomplete="off" maxlength="100" placeholder="Ej.: presidente, socio gerente" value="${v('representante_cargo')}"></label></div></div>
    ` : `
    <div class="bloque"><label class="f">DNI<input data-campo="dni" inputmode="numeric" autocomplete="off" maxlength="12" value="${v('dni')}"></label>
      ${dniCuit && dni && dni !== dniCuit ? '<p class="aviso suave m0">No coincide con el CUIL que se consultó en el BCRA.</p>' : ''}</div>
    `}
    <div class="bloque"><div class="f">Vehículo cotizado<div class="dato">${esc(r.vehiculo)} · ${esc(etiquetaAnio(r.anio))}</div></div></div>
    ${juridica() ? '' : `
    <div class="bloque"><div class="grilla">
      <label class="f">Nacionalidad<input data-campo="nacionalidad" autocomplete="off" maxlength="80" placeholder="Ej.: Argentina" value="${v('nacionalidad')}"></label>
      <label class="f">Fecha de nacimiento<input data-campo="nacimiento" type="date" max="${hoy()}" value="${v('nacimiento')}"></label></div></div>
    `}
    <div class="bloque"><p class="hint m0"><b>${juridica() ? 'Domicilio o sede social' : 'Domicilio real'}</b></p><div class="grilla">
      <label class="f">Calle<input data-campo="dom_calle" autocomplete="off" maxlength="120" value="${v('dom_calle')}"></label>
      <label class="f">Número<input data-campo="dom_numero" autocomplete="off" maxlength="12" placeholder="o S/N" value="${v('dom_numero')}"></label>
      <label class="f">Piso (opcional)<input data-campo="dom_piso" autocomplete="off" maxlength="12" value="${v('dom_piso')}"></label>
      <label class="f">Depto. (opcional)<input data-campo="dom_depto" autocomplete="off" maxlength="12" value="${v('dom_depto')}"></label>
      <label class="f">Localidad<input data-campo="dom_localidad" autocomplete="off" maxlength="100" value="${v('dom_localidad')}"></label>
      <label class="f">Código postal<input data-campo="dom_cp" autocomplete="off" maxlength="8" value="${v('dom_cp')}"></label>
      <label class="f">Departamento (opcional)<input data-campo="dom_departamento" autocomplete="off" maxlength="100" value="${v('dom_departamento')}"></label>
      <label class="f">Provincia<input data-campo="dom_provincia" autocomplete="off" maxlength="100" value="${v('dom_provincia')}"></label></div></div>
    ${juridica() ? '' : `
    <div class="bloque"><div class="f">Estado civil<div class="opciones2" role="radiogroup" aria-label="Estado civil">
        <button type="button" role="radio" data-civil="soltero" aria-checked="${L.estado_civil === 'soltero'}">Soltero/a</button>
        <button type="button" role="radio" data-civil="casado" aria-checked="${L.estado_civil === 'casado'}">Casado/a</button></div></div>
      ${L.estado_civil === 'casado' ? `<div class="grilla">
        <label class="f">Lugar del matrimonio<input data-campo="matrimonio_lugar" autocomplete="off" maxlength="200" value="${v('matrimonio_lugar')}"></label>
        <label class="f">Fecha del matrimonio<input data-campo="matrimonio_fecha" type="date" max="${hoy()}" value="${v('matrimonio_fecha')}"></label></div>
      <p class="hint m0"><b>Datos del cónyuge</b></p>
      <div class="grilla">
        <label class="f">Apellido y nombre<input data-campo="conyuge_nombre" autocomplete="off" maxlength="200" value="${v('conyuge_nombre')}"></label>
        <label class="f">DNI<input data-campo="conyuge_dni" inputmode="numeric" autocomplete="off" maxlength="10" value="${v('conyuge_dni')}"></label>
        <label class="f">Nacionalidad<input data-campo="conyuge_nacionalidad" autocomplete="off" maxlength="80" value="${v('conyuge_nacionalidad')}"></label>
        <label class="f">Fecha de nacimiento<input data-campo="conyuge_nacimiento" type="date" max="${hoy()}" value="${v('conyuge_nacimiento')}"></label>
        <label class="f ancho">Domicilio<input data-campo="conyuge_domicilio" autocomplete="off" maxlength="300" value="${v('conyuge_domicilio')}"></label></div>` : ''}</div>
    `}
    <div class="bloque"><label class="f">Celular, con característica<input data-campo="celular" type="tel" inputmode="tel" autocomplete="off" maxlength="25" placeholder="Ej.: 3534 123456" value="${v('celular')}"></label></div>
    <div class="bloque"><label class="f">CBU o CVU donde se deposita el crédito (opcional)<input data-campo="cbu" inputmode="numeric" autocomplete="off" maxlength="30" value="${v('cbu')}"></label>
      <label class="f">O, si no lo tenés a mano, el alias de la cuenta (opcional)<input data-campo="alias" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="20" placeholder="Ej.: juan.perez.mp" value="${v('alias')}"></label>
      <div class="f"><div class="opciones2" role="radiogroup" aria-label="Titular de la cuenta">
        <button type="button" role="radio" data-cuenta="propia" aria-checked="${L.cuenta === 'propia'}">Cuenta propia</button>
        <button type="button" role="radio" data-cuenta="terceros" aria-checked="${L.cuenta === 'terceros'}">De un tercero</button></div></div>
      ${L.cuenta === 'terceros' ? `<div class="grilla">
        <label class="f">Titular de la cuenta (nombre o razón social)<input data-campo="cuenta_titular" autocomplete="off" maxlength="200" value="${v('cuenta_titular')}"></label>
        <label class="f">CUIT o CUIL del titular<input data-campo="cuenta_cuit" inputmode="numeric" autocomplete="off" maxlength="20" value="${v('cuenta_cuit')}"></label>
        <label class="f ancho">Relación con el cliente (opcional)<input data-campo="cuenta_relacion" autocomplete="off" maxlength="120" placeholder="Ej.: agencia vendedora, cónyuge" value="${v('cuenta_relacion')}"></label></div>` : ''}
      ${L.cuenta === 'terceros' ? '<p class="hint m0">Si la cuenta es de un tercero, sumá a los archivos una constancia que muestre el CBU o alias y quién es el titular.</p>' : ''}</div>
    <div class="bloque"><label class="f">Notas y aclaraciones (opcional)<textarea data-campo="notas" maxlength="1000" rows="4" placeholder="Ej.: el Central informa una deuda que ya está paga y todavía no se actualizó; te adjunto el libre deuda.">${v('notas')}</textarea></label>
      <p class="hint m0">${MOSTRADOR ? 'Quedan guardadas con el crédito.' : 'Escribí cualquier cosa que la Mutual tenga que saber para evaluar el crédito. Si hace falta un libre deuda u otro comprobante, subilo en la documentación (paso 4).'}</p></div>
    ${MOSTRADOR ? htmlExtrasMutual() : `<label class="check"><input type="checkbox" id="chkConformidad" ${L.conformidad ? 'checked' : ''}> El cliente está de acuerdo con enviar estos datos y documentos a la Asociación Mutual Bell para que evalúe el crédito.</label>`}
    ${L.errores.length ? `<div class="aviso m0" role="alert" id="erroresSol"><b>Antes de ${MOSTRADOR ? 'aprobar' : 'enviar'}, falta:</b><ul>${L.errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
    ${L.error ? `<p class="aviso m0" role="alert">${esc(L.error)}</p>` : ''}
    ${L.preparando ? '<p class="hint m0">Preparando las fotos…</p>' : ''}
    ${MOSTRADOR ? htmlAprobar() : S.yo.miembro ? '<p class="hint m0">Vista previa de la Mutual: la agencia ve acá el botón «Enviar solicitud a la Mutual».</p>'
      : `<div class="acciones"><button class="btn primario" type="button" id="btnEnviarSol" ${L.enviando || L.preparando ? 'disabled' : ''}>${L.enviando ? esc(L.progreso || 'Enviando…') : 'Enviar solicitud a la Mutual'}</button></div>`}
  </section>`;
  return html;
}

// La hoja impresa es la misma que usa el panel máster (hoja.js). La foto se completa sola si llega después del resultado.
const hojaImprimir = (r, vehiculo) => htmlHoja({
  monto: r.monto, planes: [r], vehiculo, idFoto: 'hojaFoto',
  foto: S.foto?.ref === S.version ? S.foto.src : '',
});

/** Lo que explica de dónde sale el monto: la cuota pedida (cuentas con lo que escribió la agencia). */
function avisosDeMonto(r) {
  const xs = [];
  if (r.cuota_max && r.pidio && r.monto < r.pidio) xs.push(`Con una cuota de hasta ${plata(r.cuota_max)} en ${r.cuotas} cuotas se llega a ${plata(r.monto)}: faltan ${plata(r.pidio - r.monto)} del monto pedido. Probá con más cuotas.`);
  else if (!r.cuota_max && r.pidio && r.monto < r.pidio) xs.push(`Pediste ${plata(r.pidio)}, pero la Mutual financia hasta ${plata(r.monto)}.`);
  return xs.map((x) => `<p class="aviso suave m0 no-imprimir">${esc(x)}</p>`).join('');
}

function vistaResultado(r) {
  if (!r.financiable) return `<section class="card resultado" id="resultado"><h2>No se puede financiar</h2><p class="m0">${esc(r.mensaje || 'Este vehículo no alcanza las condiciones del crédito.')}</p></section>`;
  return `<section class="card resultado ticket" id="resultado">
    <div class="vehiculo-cab">
      <figure class="figura" id="fotoVehiculo">${S.foto?.ref === S.version && S.foto.src ? `<img src="${S.foto.src}" alt="Foto del vehículo">` : ''}</figure>
      <div class="vehiculo-datos"><div class="card-cab"><h2>${esc(r.vehiculo)}</h2><span class="etq">${esc(etiquetaAnio(r.anio))}</span></div>
        ${MOSTRADOR && r.valor_vehiculo ? `<div class="cuota-grande no-imprimir" id="valorVehiculo">Valor del vehículo <b>${plata(r.valor_vehiculo)}</b></div>` : ''}</div>
    </div>
    ${!MOSTRADOR && r.valor_vehiculo ? `<div class="cuota-grande no-imprimir">Valor del vehículo (solo lo ves vos) <b>${plata(r.valor_vehiculo)}</b></div>` : ''}
    <div class="cuota-grande tk-cifra">Crédito de <b>${plata(r.monto)}</b> en ${r.cuotas} ${r.cuotas === 1 ? 'cuota' : 'cuotas'} de <b>${plata(r.cuota)}</b></div>
    ${avisosDeMonto(r)}
    <table><tbody>
      <tr><td>Total a pagar</td><td class="num">${plata(r.total)}</td></tr>
      ${MOSTRADOR ? '' : `<tr><td>Gastos de otorgamiento (incluidos en las cuotas)</td><td class="num">${plata(r.gastos_otorgamiento)}</td></tr>`}
    </tbody></table>
    ${MOSTRADOR ? htmlGastosMutual(r) : ''}
    ${r.cuota_max ? `<p class="hint m0 no-imprimir">Con una cuota de hasta ${plata(r.cuota_max)}: cada botón muestra la cuota y hasta qué monto llega.</p>` : ''}
    ${teclasDePlazo(r, 'data-plazo', 'Elegí el plazo', S.cargando === 'cotizar')}
    ${r.contacto ? `<p class="leyenda m0">${esc(r.contacto)}</p>` : ''}
    ${hojaImprimir(r, `${r.vehiculo} · ${etiquetaAnio(r.anio)}`)}
    <div class="acciones no-imprimir">
      <button class="btn" type="button" id="btnWhatsapp">${iconoWa}Enviar al cliente por WhatsApp</button>
      <button class="btn" type="button" id="btnImprimir">Imprimir</button>
    </div>
    ${vistaAvanzar()}
  </section>`;
}

// La agencia ve «Recibida» donde la Mutual tiene `pendiente`: lo primero que pasa es que le llega.
const ESTADOS = { pendiente: ['Recibida', ''], en_analisis: ['En análisis', 'rev'], aprobada: ['Aprobada', 'ok'], rechazada: ['Rechazada', 'no'] };
const DICE_ESTADO = { pendiente: 'La Mutual recibió la solicitud.', en_analisis: 'La Mutual la está analizando.' };

// ───────────────────────── Novedades de «Mis solicitudes» ─────────────────────────
// Un número en la solapa avisa cuando una solicitud cambió de estado desde la última vez que la agencia la miró.
// Lo recordado vive en este dispositivo (id → estado visto): es una comodidad, no un dato que importe guardar.
const VISTAS = 'agencias.vistas';
const leerVistas = () => { try { return JSON.parse(localStorage.getItem(VISTAS) || '{}') || {}; } catch { return {}; } };
const guardarVistas = (m) => { try { localStorage.setItem(VISTAS, JSON.stringify(m)); } catch { /* sin almacenamiento: no hay avisos, nada más */ } };
/** Lo que se recuerda de una solicitud: el estado y, si la Mutual pidió documentación, ese pedido. Al responderlo no vuelve a ser novedad. */
const huella = (x) => (x.pedido ? `${x.estado}|${x.pedido.momento}` : x.estado);
/** Las que cambiaron de estado o tienen un pedido nuevo desde que se miraron (una recién enviada, en «Recibida», no cuenta). */
const conNovedad = (xs, vistas = leerVistas()) => (xs || []).filter((x) => (x.pedido ? vistas[x.id] !== huella(x) : x.estado !== 'pendiente' && String(vistas[x.id] || '').split('|')[0] !== x.estado));
const rotuloSolicitudes = () => { const n = conNovedad(S.sols).length; return `Mis solicitudes${n ? ` (${n})` : ''}`; };
function marcarVistas() {
  const m = leerVistas();
  for (const x of S.sols || []) m[x.id] = huella(x);
  guardarVistas(m);
}
/** Mira en silencio si hay novedades y cambia solo el rótulo de la solapa, sin volver a dibujar lo que se está escribiendo. */
async function mirarNovedades() {
  if (S.fase !== 'app' || !S.yo?.habilitado || S.yo.miembro || S.vista === 'solicitudes') return;
  try { S.sols = (await fn({ accion: 'solicitudes' })).solicitudes || []; } catch { return; }
  const b = document.querySelector('[data-vista="solicitudes"]');
  if (b) b.innerHTML = icono('solicitudes') + rotuloMenu(esc(rotuloSolicitudes()));
}
setInterval(mirarNovedades, 60000);
/** Abre «Mis solicitudes» (por ejemplo, al tocar un aviso). */
function abrirMisSolicitudes() {
  if (S.fase !== 'app' || !S.yo?.habilitado || S.yo.miembro) return;
  S.vista = 'solicitudes'; S.det = null; cargarSolicitudes();
}
// Lo que manda el service worker (sw.js): llegó un aviso (se actualiza ya, sin esperar al minuto) o se tocó uno.
if (!MOSTRADOR) prepararAvisos({
  alMensaje: (d) => {
    if (d.abrir === 'solicitudes') { window.focus(); abrirMisSolicitudes(); }
    else if (d.novedad) { if (S.vista === 'solicitudes' && !S.det) cargarSolicitudes(); else mirarNovedades(); }
  },
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') mirarNovedades(); });

/** «Agencias conectadas»: le avisa a la Mutual que el cotizador está abierto y a la vista (migración 0051). Solo manda la hora
 *  de la sesión, nada de lo que se esté cotizando; con la pestaña escondida o el celular bloqueado no avisa. */
async function latir() {
  if (S.fase !== 'app' || !S.yo?.habilitado || S.yo.miembro || document.visibilityState !== 'visible') return;
  try { await fn({ accion: 'latido' }); } catch { /* es solo un aviso: se reintenta al minuto */ }
}
setInterval(latir, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') latir(); });
const etqEstado = (e) => { const [t, c] = ESTADOS[e] || [e, '']; return `<span class="etq ${c}">${esc(t)}</span>`; };

// Sello grande en vez del cartelito (pedido de la persona, 02/12/2026); «Recibida» sigue con el cartelito.
const SELLOS = { aprobada: ['aprobado', 'Aprobada'], en_analisis: ['en-revision', 'En revisión'], rechazada: ['rechazado', 'Rechazada'] };
const selloEstado = (e) => (SELLOS[e] ? `<img class="sello" src="img/sello-${SELLOS[e][0]}.png" alt="${SELLOS[e][1]}">` : etqEstado(e));

/** «Mis cotizaciones»: las últimas 50 del vendedor, para reenviarlas. Es lo que se calculó ese día: no se recalcula. */
function vistaHistorial() {
  if (!S.cots) return '<section class="card"><p class="hint m0">Cargando…</p></section>';
  if (!S.cots.length) return '<section class="card"><h2>Mis cotizaciones</h2><p class="hint m0">Todavía no hiciste cotizaciones. Aparecen acá apenas cotices un vehículo.</p></section>';
  return `<section class="card"><h2>Mis cotizaciones</h2><p class="hint">Las últimas 50. Son las condiciones de ese día: si querés una actual, cotizá de nuevo.</p>
    ${S.elimTodas ? '<span class="aviso suave m0">Se sacan todas las cotizaciones de tu lista. Tocá de nuevo para confirmarlo.</span>' : ''}
    <div class="acciones">
      <button class="btn chico" type="button" data-elimtodas>${S.elimTodas ? 'Sí, eliminar todas' : 'Eliminar todas'}</button>
      ${S.elimTodas ? '<button class="btn chico" type="button" data-elimtodas-no>Cancelar</button>' : ''}
    </div>${S.cots.map((x) => `<div class="sol">
      <div class="card-cab"><b>${esc(x.vehiculo || 'Vehículo')}</b> <span class="hint">${esc(etiquetaAnio(x.anio))}</span></div>
      <div class="hint">${esc(fechaHora(x.momento))}${x.cuit ? ` · <span class="mono">${esc(cuitLindo(x.cuit))}</span>` : ''}</div>
      <div class="mono">${plata(x.monto)} · ${x.cuotas} × ${plata(x.cuota)}</div>
      ${S.elimCot === String(x.id) ? '<span class="aviso suave m0">Se saca de tu lista. Tocá de nuevo para confirmarlo.</span>' : ''}
      <div class="acciones">
        <button class="btn chico" type="button" data-wacot="${esc(String(x.id))}">${iconoWa}Mandar por WhatsApp</button>
        <button class="btn chico" type="button" data-elimcot="${esc(String(x.id))}">${S.elimCot === String(x.id) ? 'Sí, eliminar' : 'Eliminar'}</button>
        ${S.elimCot === String(x.id) ? '<button class="btn chico" type="button" data-elimcot-no>Cancelar</button>' : ''}
      </div>
    </div>`).join('')}</section>`;
}

/** Saca una cotización de la lista (con segundo toque). Es solo del historial: el cálculo ya hecho no cambia. */
async function eliminarCotizacion(id) {
  if (S.elimCot !== id) { S.elimCot = id; S.elimTodas = false; render(); return; }
  S.elimCot = '';
  try {
    await fn({ accion: 'cotizacion_eliminar', id: Number(id) });
    S.cots = (S.cots || []).filter((c) => String(c.id) !== id);
  } catch (e) { falla(e); return; }
  render();
}

/** Saca todas las cotizaciones de la lista (con segundo toque). La función, sin `id`, oculta todas las del vendedor, no solo las 50 que se ven. */
async function eliminarTodasCotizaciones() {
  if (!S.elimTodas) { S.elimTodas = true; S.elimCot = ''; render(); return; }
  S.elimTodas = false;
  try {
    await fn({ accion: 'cotizacion_eliminar' });
    S.cots = [];
  } catch (e) { falla(e); return; }
  render();
}

// ───────────────────────── «Ver mi solicitud» ─────────────────────────
// El detalle de lo que la agencia mandó: lo pide a la función (`solicitud`), que no devuelve el % del valor del vehículo
// ni enlaces a los archivos; de estos solo se ven el nombre y el tamaño.
const ESTADO_CIVIL = { soltero: 'Soltero/a', casado: 'Casado/a', divorciado: 'Divorciado/a', viudo: 'Viudo/a', separado: 'Separado/a', conviviente: 'Conviviente' };
const fechaLinda = (f) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(f || ''); };
const tamanoLindo = (b) => { const n = Number(b) || 0; return n >= 1048576 ? `${(n / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`; };

async function verSolicitud(id) {
  S.det = { id, cargando: true }; render();
  try { S.det = { id, sol: (await fn({ accion: 'solicitud', id })).solicitud, mas: nuevoAgregado() }; } catch (e) { S.det = null; falla(e); render(); return; }
  render();
  window.scrollTo({ top: 0 });
}

// ── Agregar documentos a una solicitud ya enviada (migración 0069, pedido de la persona del 22/12/2026) ──
// Solo suma: lo que ya se mandó no se puede borrar ni reemplazar, por eso hay un paso de revisión antes de enviar.
const ADMITE_MAS = ['pendiente', 'en_analisis', 'aprobada'];
const nuevoAgregado = () => ({ xs: [], error: '', ok: '', preparando: 0, enviando: false, progreso: '' });
const lugarParaMas = (D) => MAX_ARCHIVOS - (D.sol.archivos?.length || 0) - D.mas.xs.length;

async function sumarAgregados(files) {
  const D = S.det, M = D?.mas;
  if (!M || M.enviando) return;
  M.error = ''; M.ok = '';
  for (const f of files) {
    if (lugarParaMas(D) <= 0) { M.error = `Una solicitud admite hasta ${MAX_ARCHIVOS} archivos en total.`; break; }
    M.preparando++; render();
    try { const listo = await prepararArchivo(f); M.xs.push({ file: listo, nombre: listo.name }); } catch (e) { M.error = e.message; }
    M.preparando--;
  }
  render();
}

async function enviarAgregados() {
  const D = S.det, M = D?.mas;
  if (!M || M.enviando || M.preparando || !M.xs.length) return;
  M.enviando = true; M.error = ''; M.ok = '';
  const total = M.xs.length;
  let n = 0, fallo = null;
  try {
    while (M.xs.length) {
      M.progreso = `Subiendo archivo ${n + 1} de ${total}…`; render();
      const fd = new FormData();
      fd.append('accion', 'agregar'); fd.append('id', D.id); fd.append('archivo', M.xs[0].file, M.xs[0].nombre);
      await fn(fd);
      M.xs.shift(); n++; // lo subido sale de la lista: un reintento no lo manda dos veces
    }
  } catch (e) { fallo = e; }
  // Aunque uno falle, se avisa de los que llegaron. Sin el aviso igual quedan: la Mutual los ve en su bandeja.
  if (n) {
    try { await fn({ accion: 'agregar_listo', id: D.id }); } catch { /* ya están subidos */ }
    try { D.sol = (await fn({ accion: 'solicitud', id: D.id })).solicitud || D.sol; } catch { /* queda la lista anterior */ }
  }
  M.enviando = false; M.progreso = '';
  if (n) M.ok = n === 1 ? 'Documento enviado a la Mutual.' : `${n} documentos enviados a la Mutual.`;
  if (fallo) {
    if (fallo.status === 401 || ['sin_sesion', 'sin_acceso'].includes(fallo.codigo)) { falla(fallo); return; }
    M.error = `${fallo.message}${n ? ' Los que faltan siguen en la lista: probá de nuevo.' : ''}`;
  }
  render();
}

/** Lo que pidió la Mutual y todavía no se mandó. */
const htmlPedido = (x) => (x.pedido ? `<div class="aviso suave pedido-docs"><b>La Mutual te pide documentación</b><div>${esc(x.pedido.texto)}</div></div>` : '');

function htmlAgregar(D) {
  const M = D.mas;
  if (!M || S.yo?.solo_cotiza || !ADMITE_MAS.includes(D.sol.estado)) return '';
  const lleno = lugarParaMas(D) <= 0;
  return `<div class="sol-bloque no-imprimir" id="agregarDocs"><h3>Agregar documentos</h3>
    <p class="hint m0">Sumá lo que faltaba: la Mutual recibe un aviso. Lo que ya enviaste no se borra ni se reemplaza.</p>
    ${M.ok ? `<p class="aviso ok m0" role="status">${esc(M.ok)}</p>` : ''}${M.error ? `<p class="aviso m0" role="alert">${esc(M.error)}</p>` : ''}
    ${lleno ? (M.xs.length ? '' : `<p class="hint m0">Esta solicitud ya tiene el máximo de ${MAX_ARCHIVOS} archivos.</p>`) : M.enviando ? '' : `<label class="canasta" data-canasta="agregar"><span class="canasta-t">Arrastrá los archivos acá</span><span class="canasta-btn" aria-hidden="true">+ Elegir archivos</span><input class="oculto" type="file" accept="application/pdf,image/*" multiple data-agregar aria-label="Elegir archivos para agregar"></label>
    <label class="camara-btn"><span class="camara-ico" aria-hidden="true">📷</span><span>Sacar una foto</span><input class="oculto" type="file" accept="image/*" capture="environment" data-agregar aria-label="Sacar una foto para agregar"></label>`}
    ${M.preparando ? '<p class="hint m0" role="status">Preparando los archivos…</p>' : ''}
    ${M.xs.length ? `<ul class="doc-lista">${M.xs.map((x, i) => `<li><span class="doc-nombre">${esc(x.nombre)}</span><span class="hint">${tamanoLindo(x.file.size)}</span><button class="btn chico" type="button" data-quitaragregado="${i}" ${M.enviando ? 'disabled' : ''}>Quitar</button></li>`).join('')}</ul>
    <button class="btn primario" type="button" id="btnAgregar" ${M.enviando || M.preparando ? 'disabled' : ''}>${M.enviando ? esc(M.progreso) : `Enviar ${M.xs.length === 1 ? 'el documento' : `los ${M.xs.length} documentos`} a la Mutual`}</button>` : ''}</div>`;
}

function vistaDetalle() {
  const D = S.det;
  const volver = '<button class="btn chico no-imprimir" type="button" id="btnVolverSol">← Volver a mis solicitudes</button>';
  if (D.cargando) return `<section class="card">${volver}<p class="hint m0">Cargando…</p></section>`;
  const x = D.sol, d = x.datos || {};
  const fila = (r, v) => (v === undefined || v === null || String(v).trim() === '' ? '' : `<div class="dato"><span class="hint">${esc(r)}</span><span>${esc(String(v))}</span></div>`);
  const bloque = (t, filas) => (filas.join('') ? `<div class="sol-bloque"><h3>${esc(t)}</h3>${filas.join('')}</div>` : '');
  const archivos = Array.isArray(x.archivos) ? x.archivos : [];
  const cuenta = d.cuenta === 'terceros' ? 'De un tercero' : d.cuenta === 'propia' ? 'Propia' : '';
  return `<section class="card">${volver}
    <div class="card-cab"><h2 class="m0">Mi solicitud</h2>${selloEstado(x.estado)}</div>
    ${DICE_ESTADO[x.estado] ? `<div class="hint">${esc(DICE_ESTADO[x.estado])}</div>` : ''}
    ${x.nota ? `<p class="m0">Respuesta de la Mutual: ${esc(x.nota)}</p>` : ''}
    <div class="hint">Enviada el ${esc(fechaHora(x.momento))}</div>
    ${x.pedido ? htmlPedido(x) + htmlAgregar(D) : ''}
    ${bloque('Cliente', [fila('Nombre', x.denominacion), fila('CUIT', cuitLindo(x.cuit)), fila('DNI', d.dni), fila('Celular', d.celular), fila('Empleo o actividad', d.actividad),
      fila('Nacionalidad', d.nacionalidad), fila('Fecha de nacimiento', fechaLinda(d.nacimiento)), fila(d.persona === 'juridica' ? 'Sede social' : 'Domicilio', d.domicilio), fila('Estado civil', ESTADO_CIVIL[d.estado_civil] || d.estado_civil),
      fila('Representante', d.representante_nombre), fila('DNI del representante', d.representante_dni), fila('Cargo', d.representante_cargo),
      fila('Asociado a la Mutual', d.asociado === true ? 'Sí' : d.asociado === false ? 'No' : ''), fila('Notas y aclaraciones', d.notas)])}
    ${d.estado_civil === 'casado' ? bloque('Matrimonio y cónyuge', [fila('Lugar del matrimonio', d.matrimonio_lugar), fila('Fecha del matrimonio', fechaLinda(d.matrimonio_fecha)), fila('Cónyuge', d.conyuge_nombre),
      fila('DNI del cónyuge', d.conyuge_dni), fila('Nacionalidad del cónyuge', d.conyuge_nacionalidad), fila('Nacimiento del cónyuge', fechaLinda(d.conyuge_nacimiento)), fila('Domicilio del cónyuge', d.conyuge_domicilio)]) : ''}
    ${bloque('Crédito', [fila('Vehículo', x.vehiculo ? `${x.vehiculo} (${etiquetaAnio(x.anio)})` : ''), fila('Monto', plata(x.monto)), fila('Cuotas', `${x.cuotas} × ${plata(x.cuota)}`),
      fila('Total a pagar', plata(x.total)), fila('Tasa mensual', pct(x.tasa))])}
    ${bloque('Ingresos', [fila('Cómo los obtiene', CATEGORIAS[x.categoria] || x.categoria), ...(d.monotributo_categoria ? [fila('Categoría del monotributo', d.monotributo_categoria)] : []), fila('Ingreso mensual declarado', x.ingreso ? plata(x.ingreso) : ''), fila('La cuota es el', x.relacion ? pct(x.relacion) + ' del ingreso' : '')])}
    ${bloque('Cuenta para el desembolso', [fila('CBU o CVU', d.cbu), fila('Alias', d.alias), fila('La cuenta es', cuenta), fila('Titular', d.cuenta_titular), fila('CUIT o CUIL del titular', d.cuenta_cuit ? cuitLindo(String(d.cuenta_cuit)) : ''), fila('Relación con el cliente', d.cuenta_relacion)])}
    <div class="sol-bloque"><h3>Documentación enviada</h3>${archivos.length
    ? `<ul class="m0">${archivos.map((a) => `<li>${esc(a.nombre || 'Archivo')} <span class="hint">${esc(tamanoLindo(a.tamano))}${a.agregado ? ` · agregado el ${esc(fechaHora(a.agregado))}` : ''}</span></li>`).join('')}</ul>`
    : '<p class="hint m0">No se adjuntaron archivos con esta solicitud.</p>'}</div>
    ${x.pedido ? '' : htmlAgregar(D)}
  </section>`;
}

/** «Mis solicitudes», para la agencia. */
function vistaSolicitudes() {
  if (S.det) return vistaDetalle();
  if (!S.sols) return '<section class="card"><p class="hint m0">Cargando…</p></section>';
  if (!S.sols.length) return `<section class="card"><h2>Mis solicitudes</h2><p class="hint m0">Todavía no mandaste solicitudes. Se envían desde «Cotizar», después de ver el crédito.</p>${htmlAvisos()}</section>`;
  return `<section class="card"><h2>Mis solicitudes</h2>${htmlAvisos()}${S.sols.map((x) => `<div class="sol">
      <div class="sol-cab"><div class="sol-quien"><b>${esc(x.denominacion || cuitLindo(x.cuit))}</b>
        <div class="hint"><span class="mono">${esc(cuitLindo(x.cuit))}</span>${['amarillo', 'rojo', 'sin_datos'].includes(x.semaforo) ? ' · sujeta a revisión' : ''}</div>
        ${DICE_ESTADO[x.estado] ? `<div class="hint">${esc(DICE_ESTADO[x.estado])}${S.novedades?.has(x.id) ? ' <b>Novedad</b>' : ''}</div>` : S.novedades?.has(x.id) ? '<div class="hint"><b>Novedad</b></div>' : ''}</div>${selloEstado(x.estado)}</div>
      <div>${esc(x.vehiculo)} <span class="hint">${esc(etiquetaAnio(x.anio))}</span></div>
      <div class="mono">${plata(x.monto)} · ${x.cuotas} × ${plata(x.cuota)}</div>
      ${x.nota ? `<p class="m0">Respuesta de la Mutual: ${esc(x.nota)}</p>` : ''}
      ${htmlPedido(x)}
      <div class="acciones no-imprimir"><button class="btn chico ver-sol" type="button" data-versol="${esc(x.id)}">${!S.yo?.solo_cotiza && ADMITE_MAS.includes(x.estado) ? (x.pedido ? 'Adjuntar lo que falta' : 'Ver o agregar documentos') : 'Ver mi solicitud'}</button></div>
    </div>`).join('')}</section>`;
}

// ───────────────────────── Barra de avance ─────────────────────────
// Solo para las agencias (pedido de la persona, 29/11/2026): dónde está la carga de un crédito y cuánto le falta.
const PASOS = [
  ['Cliente', 'consultá al cliente'], ['Crédito', 'elegí el vehículo y mirá el crédito'], ['Ingresos', 'cargá los ingresos'],
  ['Documentos', 'adjuntá la documentación'], ['Datos', 'completá los datos y enviá'],
];

/** Las agencias «solo cotiza» ven solo Cliente y Crédito. */
const pasos = () => (S.yo?.solo_cotiza ? PASOS.slice(0, 2) : PASOS);

function pasoActual() {
  const L = S.sol;
  if (S.yo?.solo_cotiza) return !S.bcra || !S.continuo ? 1 : 2;
  if (!S.bcra || !S.continuo) return 1;
  if (!L.abierta || !S.res?.financiable) return 2;
  if (!relacionOk() || !L.categoria || (L.categoria === 'monotributo' && !juridica() && !monotributoValido(L.monotributo))) return 3;
  // Documentación y datos aparecen juntos: pasa al último cuando esa parte llega a la mitad de la pantalla.
  const datos = $('#pasoDatos');
  return datos && datos.getBoundingClientRect().top < window.innerHeight / 2 ? 5 : 4;
}

function pintarAvance() {
  const caja = $('#avance');
  if (!caja) return;
  const PASOS = pasos(), enviada = !!S.sol.enviada, actual = enviada ? PASOS.length + 1 : pasoActual();
  // Los documentos se pueden mandar después: sin ningún archivo, ese paso no se tilda.
  const hecho = (n) => n < actual && (n !== 4 || enviada || Object.values(S.sol.docs).some((xs) => xs.length));
  const texto = enviada ? 'Solicitud enviada a la Mutual' : `Paso ${actual} de ${PASOS.length}: ${PASOS[actual - 1][1]}`;
  const html = `<ol>${PASOS.map(([nombre], i) => {
    const n = i + 1, clase = n === actual ? 'actual' : hecho(n) ? 'hecho' : n < actual ? 'pasado' : '';
    return `<li class="${clase}"${n === actual ? ' aria-current="step"' : ''}><span class="punto">${clase === 'hecho' ? '<span aria-hidden="true">✓</span><span class="solo-lector">Listo: </span>' : n}</span>${nombre}</li>`;
  }).join('')}</ol><p>${texto}</p>`;
  if (caja.dataset.html !== html) { caja.innerHTML = html; caja.dataset.html = html; } // no se redibuja en cada movimiento
}
if (!MOSTRADOR) {
  addEventListener('scroll', pintarAvance, { passive: true });
  addEventListener('resize', pintarAvance);
}

// Con la agencia adentro, el encabezado es su perfil; en el ingreso queda el de la Mutual.
function pintarEncabezado() {
  const adentro = S.fase === 'app' || S.fase === 'clave' || S.fase === 'sinacceso';
  const yo = adentro && S.yo && !S.yo.miembro ? S.yo : null;
  const salirBtn = '<button class="btn chico" type="button" id="btnSalir">Salir</button>';
  $('.cab').classList.toggle('con-perfil', !!yo);
  // El logo grande recibe al entrar; apenas se empieza a trabajar queda bajo por el resto de la visita (23/12/2026).
  if (!yo) S.perfilBajo = false;
  else if (S.vista !== 'cotizar' || S.bcra) S.perfilBajo = true;
  $('.cab').classList.toggle('perfil-bajo', !!yo && S.perfilBajo);
  $('#cabDer').innerHTML = adentro && !yo ? salirBtn : '';
  const caja = $('#perfil');
  caja.hidden = !yo;
  const vendedor = yo?.vendedor && !yo.titular ? `<small>Vendedor: ${esc(yo.vendedor)}</small>` : '';
  const html = yo ? `<div class="perfil-portada"><span class="perfil-mutual"><img src="logo.svg" alt="" width="26" height="26">Mutual Bell</span></div>
    <div class="perfil-foto">${esLogo(yo.logo) ? `<img src="${yo.logo}" alt="Logo de ${esc(yo.agencia)}" width="132" height="132">` : `<span aria-hidden="true">${esc(iniciales(yo.agencia))}</span>`}</div>
    <div class="perfil-datos"><b>${esc(yo.agencia)}</b><small>Cotizador <span class="largo">de créditos prendarios </span>· Mutual Bell</small>${vendedor}${salirBtn}</div>` : '';
  if (caja.dataset.html !== html) { caja.innerHTML = html; caja.dataset.html = html; }
}

function render() {
  if (MOSTRADOR) { // el encabezado y las solapas son del panel
    $('#nuevo').innerHTML = S.fase === 'app' ? vistaCotizar()
      : S.fase === 'error' ? `<section class="card ingreso"><h2>No se pudo abrir</h2><p class="hint m0">${esc(S.error)}</p></section>` : '<p class="hint">Abriendo…</p>';
    return;
  }
  pintarEncabezado();
  const m = $('#main');
  if (S.fase === 'cargando') m.innerHTML = '<p class="hint">Abriendo el cotizador…</p>';
  else if (S.fase === 'ingreso') m.innerHTML = vistaIngreso();
  else if (S.fase === 'clave') m.innerHTML = vistaClave();
  else if (S.fase === 'sinacceso') m.innerHTML = '<section class="card ingreso"><h2>Esta cuenta no está habilitada</h2><p class="hint m0">Consultá con la Asociación Mutual Bell.</p></section>';
  else {
    const rapida = S.yo.rapida && !S.yo.miembro;
    const tecla = (k, t) => `<button role="tab" data-vista="${k}" aria-selected="${S.vista === k}">${icono(k)}${rotuloMenu(t)}</button>`;
    const tabs = S.yo.habilitado && !S.yo.miembro ? `<nav class="tabs menu no-imprimir" role="tablist">${tecla('cotizar', 'Cotizar')}${rapida ? tecla('rapida', 'Simulación rápida') : ''}${tecla('historial', 'Mis cotizaciones')}${S.yo.solo_cotiza ? '' : tecla('solicitudes', esc(rotuloSolicitudes()))}</nav>` : '';
    const cargando = S.vista !== 'solicitudes' && S.vista !== 'historial' && !(S.vista === 'rapida' && rapida) && (S.yo.habilitado || S.yo.miembro);
    const avance = cargando ? '<nav id="avance" class="avance no-imprimir" aria-label="Avance de la solicitud"></nav>' : '';
    m.innerHTML = tabs + avance + (S.vista === 'solicitudes' ? vistaSolicitudes() : S.vista === 'historial' ? vistaHistorial() : S.vista === 'rapida' && rapida ? vistaRapida() : vistaCotizar());
    pintarAvance();
  }
  $('#pie').textContent = S.fase === 'app' ? 'Simulación de referencia sujeta a aprobación crediticia de la Asociación Mutual Bell.' : '';
}

// ───────────────────────── Eventos ─────────────────────────
document.addEventListener('submit', (e) => {
  if (ajeno(e)) return;
  const f = e.target;
  e.preventDefault();
  if (f.id === 'fIngreso') ingresar(f.elements.email.value, f.elements.clave.value);
  else if (f.id === 'fClave') cambiarClave(f.elements.a.value, f.elements.b.value);
  else if (f.id === 'fCliente') consultarCliente();
});

// Arrastrar los archivos al recuadro (en la compu; en el celular se toca y se eligen de la galería).
const canastaDe = (e) => e.target.closest?.('[data-canasta]');
document.addEventListener('dragover', (e) => { const c = canastaDe(e); if (!c) return; e.preventDefault(); c.classList.add('encima'); });
document.addEventListener('dragleave', (e) => { canastaDe(e)?.classList.remove('encima'); });
document.addEventListener('drop', (e) => {
  const c = canastaDe(e);
  if (!c) return;
  e.preventDefault(); c.classList.remove('encima');
  if (e.dataTransfer?.files?.length && c.dataset.canasta === 'agregar') sumarAgregados([...e.dataTransfer.files]);
  else if (e.dataTransfer?.files?.length) agregarArchivos(c.dataset.canasta, [...e.dataTransfer.files]);
});
// Soltar un archivo fuera del recuadro no tiene que abrirlo en la pantalla y perder lo cargado.
for (const ev of ['dragover', 'drop']) window.addEventListener(ev, (e) => { if (e.dataTransfer?.types?.includes('Files') && !canastaDe(e)) e.preventDefault(); });

document.addEventListener('change', (e) => {
  if (ajeno(e)) return;
  const t = e.target;
  if (cambioLink(t)) return;
  if (t.id === 'selMarca') elegirMarca(t.value);
  else if (t.id === 'selModelo') elegirModelo(t.value);
  else if (t.id === 'selAnio') elegirAnio(t.value);
  else if (t.id === 'selPlazo') { S.plazo = Number(t.value); if (S.res) cotizar(); }
  else if (t.dataset.camara && t.files?.length) { const xs = [...t.files]; t.value = ''; agregarFoto(t.dataset.camara, xs); }
  else if (t.hasAttribute('data-agregar') && t.files?.length) { const xs = [...t.files]; t.value = ''; sumarAgregados(xs); }
  else if (t.dataset.slot && t.files?.length) { const xs = [...t.files]; t.value = ''; agregarArchivos(t.dataset.slot, xs); }
  else if (t.id === 'chkConformidad') S.sol.conformidad = t.checked;
});

document.addEventListener('input', (e) => {
  if (ajeno(e)) return;
  const t = e.target;
  if (t.id === 'inMonto') {
    const n = soloNumero(t.value);
    S.monto = n ? n.toLocaleString('es-AR') : '';
    if (t.value !== S.monto) { t.value = S.monto; }
  } else if (t.id === 'inCuotaMax') {
    const n = soloNumero(t.value);
    S.cuotaMax = n ? n.toLocaleString('es-AR') : '';
    if (t.value !== S.cuotaMax) t.value = S.cuotaMax;
  } else if (t.id === 'inVersion') {
    // Se escribe para buscar: si había una versión elegida, deja de estarlo. Solo se redibuja la lista (no se pierde el teclado).
    S.buscaVer = t.value;
    if (S.version) { S.version = ''; S.anios = null; S.res = null; const b = $('#btnCotizar'); if (b) b.disabled = true; quitarDespues(t.closest('section')); }
    abrirLista(t.value);
  } else if (t.id === 'inCuit') {
    escribirCuit(t);
  }
  else if (t.dataset.gasto) { S.mut.gastos = { ...S.mut.gastos, [t.dataset.gasto]: t.value }; S.mut.gastosAbierto = true; S.sol.confirmar = false; }
  else if (t.id === 'inMutMonto') { S.mut.monto = t.value; S.mut.abierto = true; }
  else if (t.id === 'inMutTasa') { S.mut.tasa = t.value; S.mut.abierto = true; }
  else if (t.id === 'inIngresoCalc') {
    const n = soloNumero(t.value);
    S.sol.ingresoCalc = n ? n.toLocaleString('es-AR') : '';
    if (t.value !== S.sol.ingresoCalc) t.value = S.sol.ingresoCalc;
    $('#resRelCalc').innerHTML = htmlResultadoCalc(); // solo esta parte, para no perder el teclado
  }
  else if (t.id === 'inIngreso') {
    const antes = relacionOk(), n = soloNumero(t.value);
    S.sol.ingreso = n ? n.toLocaleString('es-AR') : '';
    if (t.value !== S.sol.ingreso) t.value = S.sol.ingreso;
    if (S.sol.categoria && antes !== relacionOk()) {
      // Con la categoría ya elegida, pasar el tope muestra u oculta los pasos siguientes: se redibuja todo y se
      // vuelve al campo, con el cursor al final.
      render();
      const c = $('#inIngreso');
      c?.focus(); c?.setSelectionRange(c.value.length, c.value.length);
    } else {
      const b = $('#bloqueRelacion'); // solo esta parte, para no perder el teclado mientras escribe
      if (b) b.innerHTML = htmlRelacion();
    }
  } else if (t.dataset.campo) {
    S.sol[t.dataset.campo] = t.value;
    // En la Mutual, lo que se cambia después de «Aprobar crédito» pide confirmar de nuevo.
    if (MOSTRADOR && S.sol.confirmar) { S.sol.confirmar = false; render(); $(`[data-campo="${t.dataset.campo}"]`)?.focus(); }
    if (t.dataset.campo === 'dom_localidad') {
      const p = completarProvincia(S.sol.dom_provincia, S.sol.provinciaPuesta, S.sol.dom_localidad);
      Object.assign(S.sol, { dom_provincia: p.provincia, provinciaPuesta: p.puesto });
      const cp = $('[data-campo="dom_provincia"]');
      if (cp) cp.value = p.provincia;
    }
    if (t.dataset.campo === 'dom_localidad' || t.dataset.campo === 'dom_provincia') {
      const x = completarCP(S.sol.dom_cp, S.sol.cpPuesto, S.sol.dom_localidad, S.sol.dom_provincia);
      Object.assign(S.sol, { dom_cp: x.cp, cpPuesto: x.puesto });
      const c = $('[data-campo="dom_cp"]'); // solo ese casillero, sin redibujar lo que se está escribiendo
      if (c) c.value = x.cp;
      if (MOSTRADOR) {
        const d = completarDepto(S.sol.dom_departamento, S.sol.deptoPuesto, S.sol.dom_localidad, S.sol.dom_provincia);
        Object.assign(S.sol, { dom_departamento: d.departamento, deptoPuesto: d.puesto });
        const cd = $('[data-campo="dom_departamento"]');
        if (cd) cd.value = d.departamento;
      }
    }
  }
  else if (t.dataset.rap && S.rap) {
    const k = t.dataset.rap;
    if (k.startsWith('g.')) S.rap.g[k.slice(2)] = t.value;
    else if (k === 'capital') { const n = soloNumero(t.value); S.rap.capital = n ? n.toLocaleString('es-AR') : ''; if (t.value !== S.rap.capital) t.value = S.rap.capital; }
    else S.rap[k] = t.value;
  }
});

// La lista de versiones: se abre al entrar al campo (completa, para mirar) y se cierra al tocar afuera.
document.addEventListener('focusin', (e) => {
  if (e.target.id === 'inVersion') { e.target.select(); abrirLista(S.version ? '' : e.target.value); }
});
document.addEventListener('toggle', (e) => {
  if (e.target.id === 'gastosMutual') S.mut.gastosAbierto = e.target.open;
  if (e.target.id === 'rapOtros' && S.rap) S.rap.otros = e.target.open;
  if (e.target.id === 'relCalc') S.sol.relAbierto = e.target.open;
}, true);
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.combo')) cerrarLista();
  else if (e.target.closest('#listaVersiones')) e.preventDefault(); // que el campo no pierda el foco antes del toque
});
document.addEventListener('keydown', (e) => {
  if (e.target.id !== 'inVersion') return;
  if (e.key === 'Escape') cerrarLista();
  else if (e.key === 'Enter') { // Enter elige la primera de la lista
    e.preventDefault();
    const b = $('#listaVersiones [data-ver]');
    if (b) elegirVersion(b.dataset.ver);
  } else if (e.key === 'ArrowDown') { e.preventDefault(); abrirLista(e.target.value); $('#listaVersiones [data-ver]')?.focus(); }
});
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (!t.dataset?.ver) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); t.nextElementSibling?.focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); (t.previousElementSibling || $('#inVersion'))?.focus(); }
  else if (e.key === 'Escape') { cerrarLista(); $('#inVersion')?.focus(); }
});

document.addEventListener('click', (e) => {
  if (ajeno(e)) return;
  const t = e.target.closest('button');
  if (!t) return;
  if (clicLink(t)) return;
  if (!MOSTRADOR && clicAvisos(t)) return;
  if (t.dataset.ver) { elegirVersion(t.dataset.ver); return; }
  if (t.id === 'btnSalir') salir(true);
  else if (t.id === 'btnCotizar') cotizar();
  else if (t.dataset.plazo) { S.plazo = Number(t.dataset.plazo); if (S.res) cotizar(); else render(); }
  else if (MOSTRADOR && ['btnWhatsapp', 'btnImprimir'].includes(t.id) && S.res) {
    aplicarMutual(); render();
    if (S.mut.error) return;
    if (t.id === 'btnImprimir') imprimir();
    else window.open(`https://wa.me/?text=${encodeURIComponent(textoParaComprador(S.res))}`, '_blank', 'noopener');
  }
  else if (t.id === 'btnWhatsapp' && S.res) window.open(`https://wa.me/?text=${encodeURIComponent(textoParaComprador(S.res))}`, '_blank', 'noopener');
  else if (t.id === 'btnImprimir') imprimir();
  else if (t.id === 'btnOtroCliente') otroCliente();
  else if (t.id === 'btnContinuar') { S.continuo = true; render(); }
  else if (t.id === 'btnVerBcra') { S.verBcra = !S.verBcra; render(); $('#btnVerBcra')?.focus(); }
  else if (t.id === 'btnCambiarAuto') { S.verAuto = true; render(); $('#selMarca')?.focus(); }
  else if (t.dataset.modo) { // el otro dato se borra: lo que no se ve no puede cambiar la cuenta
    if (S.modo !== t.dataset.modo) Object.assign(S, { modo: t.dataset.modo, monto: '', cuotaMax: '', error: '' });
    render(); $(S.modo === 'cuota' ? '#inCuotaMax' : '#inMonto')?.focus();
  }
  else if (t.id === 'btnAvanzar') abrirSolicitud();
  else if (t.dataset.ingresos) { S.sol.ingresos = t.dataset.ingresos === 'si'; render(); if (S.sol.ingresos) $('#inIngreso')?.focus(); }
  else if (t.dataset.categoria) { S.sol.categoria = t.dataset.categoria; render(); }
  else if (t.dataset.monocat) { S.sol.monotributo = t.dataset.monocat; render(); }
  else if (t.dataset.civil) { S.sol.estado_civil = t.dataset.civil; render(); }
  else if (t.dataset.cuenta) { S.sol.cuenta = t.dataset.cuenta; render(); }
  else if (t.dataset.asociado) { S.sol.asociado = t.dataset.asociado; render(); }
  else if (t.dataset.chk) {
    const k = t.dataset.chk, auto = estadosAuto(S.sol);
    if (auto) { const L = S.sol, man = (L.chkMan ||= {}); man[k] = !(k in man ? man[k] : auto[k]?.estado === 'ok'); }
    else S.sol.chk[k] = !S.sol.chk[k];
    render();
  }
  else if (t.dataset.quitar) quitarArchivo(t.dataset.quitar, Number(t.dataset.i));
  else if (t.id === 'btnEnviarSol') enviarSolicitud();
  else if (t.id === 'btnMutAplicar' || t.id === 'btnGastosAplicar') { aplicarMutual(); render(); }
  else if (t.id === 'btnAprobar') pedirAprobacion();
  else if (t.id === 'btnAprobarSi') aprobarCredito();
  else if (t.id === 'btnAprobarNo') { S.sol.confirmar = false; render(); }
  else if (t.dataset.wacot) { const x = S.cots?.find((c) => String(c.id) === t.dataset.wacot); if (x) window.open(`https://wa.me/?text=${encodeURIComponent(textoParaComprador(x))}`, '_blank', 'noopener'); }
  else if (t.dataset.elimcot) eliminarCotizacion(t.dataset.elimcot);
  else if (t.hasAttribute('data-elimcot-no')) { S.elimCot = ''; render(); }
  else if (t.hasAttribute('data-elimtodas')) eliminarTodasCotizaciones();
  else if (t.hasAttribute('data-elimtodas-no')) { S.elimTodas = false; render(); }
  else if (t.id === 'btnRapida') simularRapida();
  else if (t.dataset.plazorap && S.rap) { S.rap.cuotas = t.dataset.plazorap; simularRapida(); }
  else if (t.id === 'btnRapidaReset') { S.rap = { ...nuevaRapida(), capital: S.rap?.capital || '', cuotas: S.rap?.cuotas || nuevaRapida().cuotas }; render(); }
  else if (t.id === 'btnWhatsappRapida' && S.rap?.res) window.open(`https://wa.me/?text=${encodeURIComponent(textoRapida(S.rap.res))}`, '_blank', 'noopener');

  else if (t.dataset.versol) verSolicitud(t.dataset.versol);
  else if (t.id === 'btnAgregar') enviarAgregados();
  else if (t.dataset.quitaragregado && S.det?.mas && !S.det.mas.enviando) { S.det.mas.xs.splice(Number(t.dataset.quitaragregado), 1); render(); }
  else if (t.id === 'btnVolverSol') { S.det = null; render(); }
  else if (t.dataset.vista) { S.vista = t.dataset.vista; S.det = null; if (S.vista === 'solicitudes') cargarSolicitudes(); else if (S.vista === 'historial') cargarCotizaciones(); else render(); }
});

sb?.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && S.fase === 'app') { S.fase = 'ingreso'; render(); } });
if (!MOSTRADOR) arrancar(); // en el panel arranca cuando se abre la solapa

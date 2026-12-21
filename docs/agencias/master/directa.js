// «Prenda directa» (pedido de la persona del 29/11/2026): solapa del panel máster, que solo abre la Mutual. Se adjuntan el
// título del automotor y el DNI (PDF o JPG, arrastrando o con la cámara), se leen, se escriben a mano capital, tasa,
// gastos y cuotas, se muestra una vista previa y, con el OK, el crédito queda aprobado en Solicitudes y salen los PDF de
// la prenda y los contratos. Acá no se importa la conexión con la base: lo que habla con ella lo pasa app.js (`api`).
//
// El BCRA se consulta y se muestra, pero no frena (decisión de la persona). Para guardar, la base exige una consulta
// (public.mostrador_aprobar, sin cambios): si el BCRA no responde, se pueden sacar los PDF sin guardar, y se avisa.
import { simularCredito } from '../../cobranzas/vehiculos.js';
import { esc, plata, hoy } from '../../cobranzas/textos.js';
import { MAX_BYTES, tipoArchivo, cuitValido, dniDelCuit, esJuridica, revisarDatos } from '../solicitud.js?v=20261221a';
import { completarCP, completarProvincia, completarDepto } from '../cp.js?v=20261218a';
import { GASTOS_MUTUAL, gastosDe, tasaHabitual } from './mostrador.js?v=20261218a';
import { datosDeSolicitud, armarFormularios, conDomicilioDelDeudor, textoVencimientos, faltanFormularios, mismoNombre } from './prendaforms.js?v=20261218a';
import { armarAsentimiento, faltanAsentimiento } from './asentimiento.js?v=20261218a';
import { armarRecibo } from './recibo.js?v=20261218a';
import { agregarHojas, agregarConstancia, cargarConstancia } from './anexos.js?v=20261218a';
import { agregarHojaInterna, liquidacionDe, desgloseGastos } from './interna.js?v=20261218a';

export const MAX_POR_GRUPO = 4; // archivos del título y del DNI
const MAX_JUNTOS = 14 * 1024 * 1024; // lo que acepta la lectura (leer.js)
const GRUPOS = [['titulo', 'Título del auto'], ['dni', 'DNI (frente y dorso)']];

/** Los demás gastos: salen de Parámetros y acá se pueden cambiar para este crédito. */
const OTROS_GASTOS = [
  ['sellado', 'Sellado (%)'], ['arancel', 'Arancel del Registro (%)'], ['arancelMin', 'Arancel mínimo ($)'],
  ['seguro', 'Seguro por cuota (% del capital)'], ['administrativos', 'Gastos administrativos por cuota ($)'],
  ['cuotaSocial', 'Cuota social por cuota ($)'], ['igr', 'IGR (% de los intereses)'],
];
/** En la pantalla no se muestran (pedido de la persona del 30/11/2026): se calculan siempre con lo de Parámetros. */
const GASTOS_OCULTOS = new Set(['arancelMin', 'seguro', 'administrativos', 'cuotaSocial', 'igr']);
const VEHICULO = [['dominio', 'Dominio'], ['marca', 'Marca'], ['tipo', 'Tipo'], ['modelo', 'Modelo'], ['anio', 'Año'], ['marcaMotor', 'Marca del motor'], ['motor', 'N° de motor'], ['marcaChasis', 'Marca del chasis'], ['chasis', 'N° de chasis']];

export const nuevaDirecta = () => ({
  paso: 'cargar', archivos: { titulo: [], dni: [] }, preparando: 0, leyendo: false, lectura: null, errorArchivos: '',
  c: {
    nombre: '', cuit: '', dni: '', nacimiento: '', nacionalidad: 'Argentina', estado_civil: '', actividad: '', celular: '',
    dom_calle: '', dom_numero: '', dom_piso: '', dom_depto: '', dom_cp: '', cpPuesto: '', dom_localidad: '', dom_departamento: '', deptoPuesto: '', dom_provincia: '', provinciaPuesta: '',
    matrimonio_lugar: '', matrimonio_fecha: '', conyuge_nombre: '', conyuge_dni: '', conyuge_nacionalidad: 'Argentina', conyuge_domicilio: '', conyuge_nacimiento: '',
  },
  v: Object.fromEntries(VEHICULO.map(([k]) => [k, ''])),
  k: { capital: '', cuotas: '', tasa: '', tna: '-', g: {} },
  errores: [], previa: null, consultando: false, guardando: false, progreso: '', confirmar: true, error: '', pdfs: null, guardado: false, fallaron: [],
});

// ───────────────────────── La cuenta ─────────────────────────
const sinSignos = (x) => String(x ?? '').trim().replace(/\s|\$|%/g, '');
/** «1.500.000» o «1.500.000,50» → número; NaN si no se entiende. */
export function importe(x) {
  const t = sinSignos(x);
  if (t === '') return null;
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'));
  return Number(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
}
/** Un porcentaje admite coma o punto como decimal: «6.5» son seis y medio. */
export const porcentajeDe = (x) => { const t = sinSignos(x).replace(',', '.'); return t === '' ? null : Number(t); };
const escribir = (n, dec = 3) => (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: dec });
const ES_PCT = new Set(['sellado', 'arancel', 'seguro', 'igr']);

/** Los gastos del crédito: Parámetros, los tres de la Mutual y lo que se haya escrito para este caso. { g } o { error }. */
export function gastosDirecta(ajustes, escritos = {}) {
  for (const [k, rotulo] of [...OTROS_GASTOS, ...GASTOS_MUTUAL]) {
    const t = String(escritos[k] ?? '').trim();
    if (t === '') continue;
    const n = ES_PCT.has(k) ? porcentajeDe(t) : importe(t);
    if (!(n >= 0) || (ES_PCT.has(k) && n > 100)) return { error: `Revisá el gasto «${rotulo}».` };
  }
  const g = gastosDe(ajustes, escritos);
  for (const [k] of GASTOS_MUTUAL) if (String(escritos[k] ?? '').trim() !== '') g[k] = importe(escritos[k]);
  for (const [k] of OTROS_GASTOS) if (String(escritos[k] ?? '').trim() !== '') g[k] = ES_PCT.has(k) ? porcentajeDe(escritos[k]) : importe(escritos[k]);
  return { g };
}

export function calcularDirecta(k, ajustes, vehiculoAnio = '') {
  const capital = importe(k.capital), cuotas = Number(sinSignos(k.cuotas));
  const t = porcentajeDe(k.tasa), tasa = t === null ? tasaHabitual(vehiculoAnio || '0km', ajustes) : t;
  if (!(capital > 0)) return { error: 'Escribí el capital.' };
  if (!(Number.isInteger(cuotas) && cuotas >= 1 && cuotas <= 120)) return { error: 'Escribí la cantidad de cuotas (de 1 a 120).' };
  if (!(tasa >= 0 && tasa <= 100)) return { error: 'Revisá la tasa mensual.' };
  const x = gastosDirecta(ajustes, k.g);
  if (x.error) return x;
  const sim = simularCredito({ capital, cuotas, g: x.g, tasa });
  if (!sim) return { error: 'No se pudo calcular el crédito con estos datos.' };
  return { sim: { ...sim, capital, cuotas, tasa } };
}

/** Los datos del cliente, el vehículo y la cuenta, controlados. { errores } o { datos, sim, cuit }. */
export function revisarDirecta(D, ajustes, dia = hoy()) {
  const errores = [], c = D.c;
  const cuit = String(c.cuit).replace(/\D/g, ''), nombre = String(c.nombre).replace(/\s+/g, ' ').trim().slice(0, 200);
  if (nombre.length < 3) errores.push('Escribí el apellido y nombre del cliente.');
  if (!cuitValido(cuit)) errores.push('Escribí un CUIL o CUIT válido (11 números).');
  else if (esJuridica(cuit)) errores.push('Para una empresa usá «Nuevo crédito».');
  const r = revisarDatos({ ...c, cbu: '', alias: '', notas: '' }, dia, false, { mutual: true });
  if (r.errores) errores.push(...r.errores);
  else if (cuit.length === 11 && dniDelCuit(cuit) && dniDelCuit(cuit) !== String(Number(r.datos.dni))) errores.push('El DNI no coincide con el CUIL o CUIT: revisá los dos.');
  const v = Object.fromEntries(VEHICULO.map(([k]) => [k, String(D.v[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)]));
  if (!v.dominio) errores.push('Escribí el dominio del vehículo.');
  if (!v.marca) errores.push('Escribí la marca del vehículo.');
  if (v.anio && !/^\d{4}$/.test(v.anio)) errores.push('El año del vehículo tiene que tener 4 números.');
  const x = calcularDirecta(D.k, ajustes, v.anio);
  if (x.error) errores.push(x.error);
  if (errores.length) return { errores };
  return { cuit, nombre, vehiculo: v, sim: x.sim, datos: { ...r.datos, nombre_dni: nombre, vehiculo_titulo: v } };
}

/** El crédito con la forma de una solicitud, para armar los formularios igual que desde Solicitudes. */
export function solicitudDe(r, consulta) {
  return {
    cuit: r.cuit, denominacion: r.nombre, consulta: consulta?.id || null,
    vehiculo: `${r.vehiculo.marca} ${r.vehiculo.modelo}`.trim().slice(0, 200), anio: r.vehiculo.anio,
    monto: r.sim.capital, cuotas: r.sim.cuotas, cuota: r.sim.cuota, total: r.sim.totalCredito, tasa: r.sim.tasa, datos: { ...r.datos, gastos: desgloseGastos(r.sim) },
  };
}

/** Los datos listos para imprimir. La TNA sale con «-» salvo que se haya escrito otra cosa. */
export function datosImpresion(sol, tna, dia = hoy()) {
  const p = conDomicilioDelDeudor(datosDeSolicitud(sol, dia));
  const t = String(tna ?? '').trim();
  p.tna = t === '' ? 0 : t === '-' ? '-' : porcentajeDe(t) || 0;
  p.vencimientos = p.vencimientos || textoVencimientos(p);
  return p;
}

/** Con la localidad se completan provincia, código postal y departamento, sin pisar lo escrito a mano. */
export function completarDomicilio(c) {
  const p = completarProvincia(c.dom_provincia, c.provinciaPuesta, c.dom_localidad);
  Object.assign(c, { dom_provincia: p.provincia, provinciaPuesta: p.puesto });
  const cp = completarCP(c.dom_cp, c.cpPuesto, c.dom_localidad, c.dom_provincia);
  Object.assign(c, { dom_cp: cp.cp, cpPuesto: cp.puesto });
  const d = completarDepto(c.dom_departamento, c.deptoPuesto, c.dom_localidad, c.dom_provincia);
  Object.assign(c, { dom_departamento: d.departamento, deptoPuesto: d.puesto });
}

/** Lo leído completa los casilleros vacíos; lo escrito a mano no se pisa. Devuelve { puestos, avisos }. */
export function volcarLectura(D, l) {
  const puestos = [], avisos = [...(Array.isArray(l?.avisos) ? l.avisos : [])];
  const poner = (o, k, valor, rotulo, vacio = '') => {
    const nuevo = String(valor ?? '').trim(), actual = String(o[k] ?? '').trim();
    if (!nuevo) return;
    if (actual === '' || actual === vacio) { o[k] = nuevo; puestos.push(`${rotulo}: ${nuevo}`); }
    else if (actual.toUpperCase().replace(/[\s.\-]/g, '') !== nuevo.toUpperCase().replace(/[\s.\-]/g, '')) avisos.push(`${rotulo}: quedó «${actual}» y en el documento se lee «${nuevo}».`);
  };
  const t = l?.titulo, d = l?.dni, c = D.c;
  if (t) for (const [k, rotulo] of VEHICULO) poner(D.v, k, t[k], rotulo);
  if (d) {
    poner(c, 'nombre', d.nombre, 'Apellido y nombre');
    poner(c, 'dni', d.numero, 'DNI');
    poner(c, 'cuit', d.cuil, 'CUIL');
    poner(c, 'nacimiento', d.nacimiento, 'Fecha de nacimiento');
    if (d.nacionalidad && !/^argentin[ao]$/i.test(d.nacionalidad)) poner(c, 'nacionalidad', d.nacionalidad, 'Nacionalidad', 'Argentina');
    const m = d.domicilio || {};
    for (const [k, de, rotulo] of [['dom_calle', 'calle', 'Calle'], ['dom_numero', 'numero', 'Número'], ['dom_piso', 'piso', 'Piso'], ['dom_depto', 'depto', 'Depto.'], ['dom_localidad', 'localidad', 'Localidad'], ['dom_departamento', 'partido', 'Departamento'], ['dom_provincia', 'provincia', 'Provincia']]) poner(c, k, m[de], rotulo);
    if (m.calle || m.localidad) avisos.push('El domicilio salió del DNI y puede estar desactualizado: confirmalo.');
  }
  completarDomicilio(c);
  if (t?.titular && c.nombre && !mismoNombre(t.titular, c.nombre)) avisos.push(`El título está a nombre de «${t.titular}».`);
  if (!t) avisos.push('No se pudo leer el título: cargá el vehículo a mano.');
  if (!d) avisos.push('No se pudo leer el DNI: cargá el cliente a mano.');
  return { puestos, avisos };
}

// ───────────────────────── Archivos ─────────────────────────
const LADO = 2200;
/** Un PDF va como está; una foto se achica y se pasa a JPG (también las del iPhone, si el navegador las abre). */
export async function prepararArchivo(f) {
  const nombre = f.name || 'archivo';
  const tipo = tipoArchivo(new Uint8Array(await f.slice(0, 8).arrayBuffer()));
  if (tipo?.ext === 'pdf') {
    if (f.size > MAX_BYTES) throw new Error(`«${nombre}» pesa más de 10 MB.`);
    return f;
  }
  let bmp;
  try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { throw new Error(`«${nombre}» no es un PDF ni una foto que se pueda leer.`); }
  const k = Math.min(1, LADO / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  const cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close?.();
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob || blob.size > MAX_BYTES) throw new Error(`No se pudo preparar «${nombre}».`);
  return new File([blob], `${nombre.replace(/\.[^.]*$/, '') || 'foto'}.jpg`, { type: 'image/jpeg' });
}
const todos = (D) => GRUPOS.flatMap(([g, t]) => D.archivos[g].map((file) => ({ grupo: g, titulo: t, file })));
const conNombre = (x) => new File([x.file], `${x.titulo} - ${x.file.name}`.slice(0, 120), { type: x.file.type });

// ───────────────────────── Pantalla ─────────────────────────
const campo = (D, ruta, rotulo, { tipo = 'text', modo = '', pista = '', re = false } = {}) => {
  const v = ruta.split('.').reduce((o, k) => o?.[k], D) ?? '';
  return `<label class="f">${esc(rotulo)}<input data-k="ag.dir.${ruta}" type="${tipo}" value="${esc(v)}" autocomplete="off"${modo ? ` inputmode="${modo}"` : ''}${pista ? ` placeholder="${esc(pista)}"` : ''}${re ? ' data-re="1"' : ''}></label>`;
};
const lista = (xs) => `<ul class="m0">${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

function htmlCanasta(D, g, titulo) {
  const xs = D.archivos[g];
  return `<div class="dir-canasta" data-dircanasta="${g}"><b>${esc(titulo)}</b>
    <p class="hint m0">Arrastrá acá el PDF o la foto JPG.</p>
    <div class="actions">
      <label class="btn small dir-elegir">📎 Adjuntar archivo<input class="dir-oculto" type="file" accept="application/pdf,image/jpeg,.pdf,.jpg,.jpeg" multiple data-dirfile="${g}" aria-label="Adjuntar ${esc(titulo)}"></label>
      <label class="btn small dir-elegir">📷 Tomar foto<input class="dir-oculto" type="file" accept="image/*" capture="environment" data-dirfile="${g}" aria-label="Tomar foto: ${esc(titulo)}"></label>
    </div>
    ${xs.length ? `<ul class="dir-archivos">${xs.map((f, i) => `<li><span>${esc(f.name)}</span><button class="btn small" data-a="dr-quitar" data-g="${g}" data-i="${i}">Quitar</button></li>`).join('')}</ul>` : ''}</div>`;
}

function htmlCargar(D, ajustes) {
  const L = D.lectura, hay = todos(D).length, casado = D.c.estado_civil === 'casado';
  const habitual = tasaHabitual(D.v.anio || '0km', ajustes);
  const gasto = (k, t, v) => campo(D, `k.g.${k}`, t, { modo: 'decimal', pista: escribir(v) });
  return `<section class="card"><div class="card-cab"><h3>⚡ Prenda directa</h3><button class="btn small" data-a="dr-limpiar">Empezar de nuevo</button></div>
    <h4 class="m0">1 · Título y DNI</h4>
    <div class="dir-canastas">${GRUPOS.map(([g, t]) => htmlCanasta(D, g, t)).join('')}</div>
    ${D.preparando ? '<p class="hint m0" role="status">Preparando los archivos…</p>' : ''}
    ${D.errorArchivos ? `<p class="aviso-chico" role="alert">${esc(D.errorArchivos)}</p>` : ''}
    <div class="actions"><button class="btn primary" data-a="dr-leer"${!hay || D.leyendo || D.preparando ? ' disabled' : ''}>${D.leyendo ? 'Leyendo…' : L ? 'Leer de nuevo' : 'Leer los documentos'}</button></div>
    ${L ? `<div class="ag-gen-leido" role="status">${L.puestos.length ? `<p class="m0"><b>Se completó con lo leído (revisalo contra el original):</b></p>${lista(L.puestos)}` : '<p class="hint m0">No hubo nada nuevo para completar.</p>'}
      ${L.avisos.length ? `<p class="aviso-chico" role="alert"><b>Revisá:</b></p>${lista(L.avisos)}` : ''}</div>` : ''}
  </section>
  <section class="card"><h4 class="m0">2 · Cliente</h4>
    <div class="grid2">${campo(D, 'c.nombre', 'Apellido y nombre')}${campo(D, 'c.cuit', 'CUIL o CUIT', { modo: 'numeric' })}${campo(D, 'c.dni', 'DNI', { modo: 'numeric' })}${campo(D, 'c.nacimiento', 'Fecha de nacimiento', { tipo: 'date' })}${campo(D, 'c.nacionalidad', 'Nacionalidad')}
      <label class="f">Estado civil<select data-k="ag.dir.c.estado_civil" data-re="1">${[['', '—'], ['soltero', 'Soltero/a'], ['casado', 'Casado/a']].map(([a, b]) => `<option value="${a}"${D.c.estado_civil === a ? ' selected' : ''}>${b}</option>`).join('')}</select></label>
      ${campo(D, 'c.actividad', 'Profesión o actividad')}${campo(D, 'c.celular', 'Celular (con característica)', { modo: 'tel' })}
      ${campo(D, 'c.dom_calle', 'Calle')}${campo(D, 'c.dom_numero', 'Número')}${campo(D, 'c.dom_piso', 'Piso')}${campo(D, 'c.dom_depto', 'Depto.')}${campo(D, 'c.dom_localidad', 'Localidad', { re: true })}${campo(D, 'c.dom_cp', 'Código postal')}${campo(D, 'c.dom_departamento', 'Departamento')}${campo(D, 'c.dom_provincia', 'Provincia', { re: true })}</div>
    ${casado ? `<h4 class="m0">Matrimonio y cónyuge</h4><div class="grid2">${campo(D, 'c.matrimonio_lugar', 'Lugar del matrimonio')}${campo(D, 'c.matrimonio_fecha', 'Fecha del matrimonio', { tipo: 'date' })}${campo(D, 'c.conyuge_nombre', 'Cónyuge: apellido y nombre')}${campo(D, 'c.conyuge_dni', 'Cónyuge: DNI', { modo: 'numeric' })}${campo(D, 'c.conyuge_nacimiento', 'Cónyuge: fecha de nacimiento', { tipo: 'date' })}${campo(D, 'c.conyuge_nacionalidad', 'Cónyuge: nacionalidad')}${campo(D, 'c.conyuge_domicilio', 'Cónyuge: domicilio')}</div>` : ''}
    <h4 class="m0">3 · Vehículo</h4>
    <div class="grid2">${VEHICULO.map(([k, t]) => campo(D, `v.${k}`, t)).join('')}</div>
    <h4 class="m0">4 · Crédito</h4>
    <div class="grid2">${campo(D, 'k.capital', 'Capital ($)', { modo: 'decimal', pista: 'Ej.: 5.000.000' })}${campo(D, 'k.cuotas', 'Cantidad de cuotas', { modo: 'numeric', pista: 'Ej.: 24' })}${campo(D, 'k.tasa', 'Tasa mensual (%)', { modo: 'decimal', pista: escribir(habitual) })}${campo(D, 'k.tna', 'TNA que se imprime')}</div>
    <p class="hint m0">Si dejás la tasa vacía se usa ${escribir(habitual)} % mensual. La TNA sale con «-» si no escribís otra.</p>
    <details class="ag-mas" data-dirgastos${D.gastosAbierto ? ' open' : ''}><summary>Gastos</summary>
      <div class="grid2">${GASTOS_MUTUAL.map(([k, t, v]) => gasto(k, t, v)).join('')}${OTROS_GASTOS.filter(([k]) => !GASTOS_OCULTOS.has(k)).map(([k, t]) => gasto(k, t, ajustes?.gastos?.[k] || 0)).join('')}</div></details>
    ${D.errores.length ? `<div class="aviso-chico" role="alert" id="dirErrores"><b>Antes de la vista previa, falta:</b>${lista(D.errores)}</div>` : ''}
    <div class="actions"><button class="btn primary" data-a="dr-previa"${D.consultando || D.leyendo || D.preparando ? ' disabled' : ''}>${D.consultando ? 'Consultando el BCRA…' : 'Ver vista previa'}</button></div>
  </section>`;
}

const filas = (xs) => `<div class="ag-tabla"><table class="tabla"><tbody>${xs.map(([a, b]) => `<tr><td>${esc(a)}</td><td class="num">${esc(b)}</td></tr>`).join('')}</tbody></table></div>`;
const COLOR = { verde: 'Verde', amarillo: 'Amarillo', rojo: 'Rojo', sin_datos: 'Sin antecedentes' };
const fechaCorta = (f) => String(f || '').split('-').reverse().join('/');

function htmlPrevia(D, circulo) {
  const P = D.previa, r = P.r, s = r.sim, p = datosImpresion(solicitudDe(r, P.consulta), D.k.tna);
  const casado = r.datos.estado_civil === 'casado';
  const faltan = [...new Set([...faltanFormularios(p, { soloF03: true }), ...faltanFormularios(p)])];
  const faltanA = casado ? faltanAsentimiento(p) : [];
  const C = P.consulta;
  const bcra = C
    ? `<div class="aviso-chico" role="status">${circulo(C.semaforo)} <b>BCRA: ${esc(COLOR[C.semaforo] || C.semaforo)}</b> · ${esc(C.denominacion || '')}${Array.isArray(C.motivos) && C.motivos.length ? lista(C.motivos.map(String)) : ''}</div>
       ${C.denominacion && !mismoNombre(C.denominacion, r.nombre) ? `<p class="aviso-chico" role="alert">El nombre del BCRA no coincide con «${esc(r.nombre)}». Revisá el CUIL.</p>` : ''}`
    : `<div class="aviso-chico" role="alert"><b>No se pudo consultar el BCRA.</b> ${esc(P.errorBcra)} Sin la consulta el crédito no se puede guardar en Solicitudes. Podés reintentar o sacar los PDF sin guardar.</div>`;
  return `<section class="card" id="dirPrevia"><div class="card-cab"><h3>Vista previa</h3></div>
    <div class="mo-cuota"><div><span class="hint">Capital</span><b>${plata(s.capital)}</b></div><div><span class="hint">${s.cuotas} ${s.cuotas === 1 ? 'cuota' : 'cuotas'} de</span><b>${plata(s.cuota)}</b></div><div><span class="hint">Total</span><b>${plata(s.totalCredito)}</b></div></div>
    ${filas([['Tasa mensual', `${escribir(s.tasa)} %`], ['Gastos de otorgamiento (incluidos en las cuotas)', plata(s.gastos)], ['Sellado', plata(s.sellado)], ['Arancel del Registro', plata(s.arancel)], ['Primer vencimiento', fechaCorta(p.primerVto)], ['TNA que se imprime', String(D.k.tna).trim() || 'en blanco']])}
    ${bcra}
    <h4 class="m0">Datos que se van a imprimir</h4>
    ${filas([['Deudor', r.nombre], ['DNI', r.datos.dni], ['CUIL o CUIT', r.cuit], ['Nacimiento', fechaCorta(r.datos.nacimiento)], ['Nacionalidad', r.datos.nacionalidad], ['Estado civil', casado ? 'Casado/a' : 'Soltero/a'], ['Domicilio', `${r.datos.domicilio}, CP ${r.datos.dom_cp}, ${p.deudor.partido || 'sin departamento'}, ${r.datos.dom_provincia}`],
      ...(casado ? [['Cónyuge', `${r.datos.conyuge_nombre} (DNI ${r.datos.conyuge_dni})`], ['Matrimonio', `${r.datos.matrimonio_lugar}, ${fechaCorta(r.datos.matrimonio_fecha)}`]] : []),
      ...VEHICULO.map(([k, t]) => [t, r.vehiculo[k] || '—'])])}
    ${faltan.length ? `<p class="aviso-chico" role="alert"><b>Va a salir en blanco:</b> ${esc(faltan.join(', '))}.</p>` : ''}
    ${faltanA.length ? `<p class="aviso-chico" role="alert"><b>En el asentimiento va a salir en blanco:</b> ${esc(faltanA.join(', '))}.</p>` : ''}
    <label class="dir-ok"><input type="checkbox" data-k="ag.dir.revisado" data-re="1"${D.revisado ? ' checked' : ''}> Revisé los datos contra el título y el DNI.</label>
    ${D.error ? `<p class="aviso-chico" role="alert">${esc(D.error)}</p>` : ''}
    <div class="actions">
      ${C ? `<button class="btn primary" data-a="dr-ok"${!D.revisado || D.guardando ? ' disabled' : ''}>${esc(D.guardando ? D.progreso : 'OK: guardar y generar los PDF')}</button>`
        : `<button class="btn" data-a="dr-previa"${D.consultando ? ' disabled' : ''}>${D.consultando ? 'Consultando…' : 'Reintentar BCRA'}</button><button class="btn primary" data-a="dr-sin-guardar"${!D.revisado || D.guardando ? ' disabled' : ''}>Generar los PDF sin guardar</button>`}
      <button class="btn" data-a="dr-volver"${D.guardando ? ' disabled' : ''}>Corregir datos</button></div>
  </section>`;
}

function htmlListo(D) {
  const xs = D.pdfs || [];
  return `<section class="card" id="dirListo"><div class="card-cab"><h3>${D.guardado ? '✅ Crédito aprobado y guardado' : 'PDF generados (sin guardar)'}</h3></div>
    <p class="hint m0">${D.guardado ? 'Quedó en Solicitudes. Desde ahí podés reimprimir o cambiar cualquier dato de la prenda y los contratos.' : 'No quedó en Solicitudes: descargalos ahora. Si salís de esta pantalla, hay que cargar todo de nuevo.'}</p>
    ${D.fallaron.length ? `<p class="aviso-chico" role="alert">No se pudo guardar: ${esc(D.fallaron.join(', '))}.</p>` : ''}
    ${D.error ? `<p class="aviso-chico" role="alert">${esc(D.error)}</p>` : ''}
    <div class="actions">${xs.map((x, i) => `<button class="btn" data-a="dr-bajar" data-i="${i}">⬇ ${esc(x.etiqueta)}</button>`).join('')}</div>
    ${xs.length ? '<div class="actions"><button class="btn primary" data-a="dr-bajar-todo">Descargar todos</button></div>' : D.guardado ? '<div class="actions"><button class="btn primary" data-a="dr-armar">Generar los PDF otra vez</button></div>' : ''}
    <p class="hint m0">El Formulario 03 y los contratos van sobre los formularios oficiales en blanco, al 100 %. Las tres últimas hojas del PDF de los contratos, la solicitud con el recibo y el asentimiento van en papel común (A4).</p>
    <div class="actions"><button class="btn" data-a="dr-limpiar">Cargar otro</button></div></section>`;
}

export const htmlDirecta = (D, ajustes, circulo) => (D.paso === 'previa' ? htmlPrevia(D, circulo) : D.paso === 'listo' ? htmlListo(D) : htmlCargar(D, ajustes || {}));

// ───────────────────────── Acciones ─────────────────────────
/** Los PDF del crédito: el Formulario 03, los dos contratos (con sus dos hojas comunes al final), la solicitud con el recibo y, si el deudor es casado/a, el asentimiento. */
export async function armarPdfs(sol, tna, { dx = 0, dy = 0 } = {}, dia = hoy(), ajustes = {}) {
  const p = datosImpresion(sol, tna, dia);
  // Venta de la Mutual: «Mutual Bell» como concesionario; los gastos son los de la simulación (van guardados en los datos).
  Object.assign(p, { concesionario: p.concesionario || 'Mutual Bell', liquidacion: liquidacionDe({ ...sol, agencia: 'Mutual Bell' }, ajustes) });
  const nombre = String(p.deudor.nombre || 'deudor').replace(/[\\/:*?"<>|]+/g, ' ').trim();
  const pdf = (bytes, etiqueta) => ({ etiqueta, blob: new Blob([bytes], { type: 'application/pdf' }), archivo: `${dia.slice(2).replace(/-/g, '')} - ${etiqueta} - ${nombre}.pdf` });
  const xs = [
    pdf((await armarFormularios(p, { dx, dy, hoy: dia, cuales: ['f03'], firmantes: ajustes?.firmantes })).bytes, 'Formulario 03'),
    // Al final, en el mismo PDF: la hoja a continuación, el anexo para salvar correcciones y la hoja interna (09/12/2026).
    pdf(await agregarConstancia(await agregarHojaInterna(await agregarHojas((await armarFormularios(p, { dx, dy, hoy: dia, cuales: ['a', 'b'], firmantes: ajustes?.firmantes })).bytes, p, ajustes?.firmantes), p), await cargarConstancia()), 'Contratos de prenda'),
    // Con los contratos, la solicitud de ayuda económica y el recibo (09/12/2026); acá no se carga la cuenta: queda en blanco.
    pdf(await armarRecibo(p), 'Solicitud y recibo'),
  ];
  if (p.deudor.estadoCivil === 'casado') xs.push(pdf(await armarAsentimiento(p, ajustes?.firmantes), 'Asentimiento conyugal'));
  return xs;
}

/**
 * `ctx`: { dir() → el estado actual, render, ajustes() , api: { leer(archivos), consultarBCRA(cuit), aprobar(p), subir(id, file), mensaje(e, t) },
 * ajusteImpresora() → {dx, dy}, entregar(blob, archivo, otros), guardado() }.
 * Cada acción trabaja sobre el estado que había al empezar: si mientras tanto se salió o se empezó de nuevo, no escribe en el nuevo.
 */
export function controlDirecta(ctx) {
  const vigente = (D) => ctx.dir() === D;
  const pintar = (D) => { if (vigente(D)) ctx.render(); };
  const ir = (id) => document.getElementById(id)?.scrollIntoView({ block: 'start' });

  async function agregar(grupo, files) {
    const D = ctx.dir();
    if (D.paso !== 'cargar' || !D.archivos[grupo] || D.leyendo) return;
    D.errorArchivos = '';
    for (const f of files) {
      if (D.archivos[grupo].length >= MAX_POR_GRUPO) { D.errorArchivos = `Van hasta ${MAX_POR_GRUPO} archivos en cada recuadro.`; break; }
      D.preparando++; pintar(D);
      try {
        const listo = await prepararArchivo(f);
        if (todos(D).reduce((a, x) => a + x.file.size, listo.size) > MAX_JUNTOS) throw new Error('Los archivos pesan demasiado juntos (el tope es 14 MB).');
        D.archivos[grupo].push(listo);
      } catch (e) { D.errorArchivos = e.message; }
      D.preparando--;
    }
    pintar(D);
  }

  async function leer(D) {
    if (D.leyendo || D.preparando || !todos(D).length) return;
    D.leyendo = true; D.errorArchivos = ''; pintar(D);
    try {
      const l = await ctx.api.leer(todos(D).map(conNombre));
      if (vigente(D)) D.lectura = volcarLectura(D, l);
    } catch (e) { D.errorArchivos = ctx.api.mensaje(e, 'no se pudieron leer los documentos'); }
    D.leyendo = false; pintar(D);
  }

  async function previa(D) {
    if (D.consultando || D.leyendo || D.preparando || D.guardando) return;
    const r = revisarDirecta(D, ctx.ajustes());
    D.errores = r.errores || []; D.error = '';
    if (r.errores) { D.paso = 'cargar'; pintar(D); ir('dirErrores'); return; }
    D.consultando = true; pintar(D);
    let consulta = null, errorBcra = '';
    try { consulta = await ctx.api.consultarBCRA(r.cuit); } catch (e) { errorBcra = ctx.api.mensaje(e, 'la consulta no respondió'); }
    D.consultando = false;
    if (!vigente(D)) return;
    // Se vuelve a leer lo escrito: pudo cambiar mientras se consultaba.
    const ahora = revisarDirecta(D, ctx.ajustes());
    if (ahora.errores || ahora.cuit !== r.cuit) { D.errores = ahora.errores || ['El CUIL cambió durante la consulta: pedí la vista previa de nuevo.']; D.paso = 'cargar'; pintar(D); return; }
    D.previa = { r: ahora, consulta, errorBcra }; D.paso = 'previa'; D.revisado = false;
    pintar(D); ir('dirPrevia');
  }

  async function armar(D) {
    try { D.pdfs = await armarPdfs(D.final, D.k.tna, ctx.ajusteImpresora(), hoy(), ctx.ajustes()); D.error = ''; }
    catch (e) { console.error(e); D.pdfs = null; D.error = 'No se pudieron armar los PDF.'; }
  }

  async function aprobar(D) {
    if (D.guardando || D.paso !== 'previa' || !D.revisado || !D.previa?.consulta) return;
    const sol = solicitudDe(D.previa.r, D.previa.consulta), archivos = todos(D).map(conNombre);
    D.guardando = true; D.progreso = 'Guardando…'; D.error = ''; pintar(D);
    let id;
    try {
      id = await ctx.api.aprobar({ cuit: sol.cuit, consulta: sol.consulta, vehiculo: sol.vehiculo, anio: sol.anio, monto: sol.monto, cuotas: sol.cuotas,
        cuota: sol.cuota, total: sol.total, tasa: sol.tasa, nota: 'Prenda directa', datos: sol.datos });
    } catch (e) { D.guardando = false; D.error = ctx.api.mensaje(e, 'no se guardó'); pintar(D); return; }
    D.fallaron = [];
    for (const [i, f] of archivos.entries()) {
      D.progreso = `Guardando archivo ${i + 1} de ${archivos.length}…`; pintar(D);
      try { await ctx.api.subir(id, f); } catch (e) { console.error(e); D.fallaron.push(f.name); }
    }
    D.final = sol; D.guardado = true; D.progreso = 'Armando los PDF…'; pintar(D);
    await armar(D);
    D.guardando = false; D.paso = 'listo'; D.archivos = { titulo: [], dni: [] };
    pintar(D); ir('dirListo'); ctx.guardado();
  }

  async function sinGuardar(D) {
    if (D.guardando || D.paso !== 'previa' || !D.revisado || D.previa?.consulta) return;
    D.guardando = true; D.progreso = 'Armando los PDF…'; pintar(D);
    D.final = solicitudDe(D.previa.r, null); D.guardado = false;
    await armar(D);
    D.guardando = false;
    if (D.pdfs) D.paso = 'listo';
    pintar(D); ir('dirListo');
  }

  async function accion(act, b) {
    const D = ctx.dir();
    if (act === 'dr-limpiar') {
      if (D.guardando) return;
      const hayCargado = D.paso !== 'listo' && (todos(D).length || D.c.nombre || D.k.capital);
      if (hayCargado && b.dataset.seguro !== '1') { b.dataset.seguro = '1'; b.textContent = 'Tocá de nuevo para borrar todo'; return; }
      ctx.limpiar(); return;
    }
    if (act === 'dr-quitar' && !D.leyendo) { D.archivos[b.dataset.g]?.splice(Number(b.dataset.i), 1); pintar(D); return; }
    if (act === 'dr-leer') await leer(D);
    else if (act === 'dr-previa') await previa(D);
    else if (act === 'dr-volver') { D.paso = 'cargar'; D.previa = null; D.error = ''; pintar(D); }
    else if (act === 'dr-ok') await aprobar(D);
    else if (act === 'dr-sin-guardar') await sinGuardar(D);
    else if (act === 'dr-armar') { await armar(D); pintar(D); }
    else if (act === 'dr-bajar') { const x = D.pdfs?.[Number(b.dataset.i)]; if (x) await ctx.entregar(x.blob, x.archivo); }
    else if (act === 'dr-bajar-todo' && D.pdfs?.length) { const [x, ...otros] = D.pdfs; await ctx.entregar(x.blob, x.archivo, otros); }
  }

  const completar = () => completarDomicilio(ctx.dir().c);

  return { accion, agregar, completar };
}

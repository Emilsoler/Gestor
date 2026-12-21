// «Descargar todo en un PDF» de una solicitud de agencia (panel máster → Solicitudes): junta en un
// solo PDF los documentos que subió la agencia, ordenados por casillero, con una carátula que dice qué hay y qué
// falta. Los PDF entran con sus páginas tal cual; cada foto (JPG) va en una página A4, achicada para que entre.
//
// Lo arma el navegador con pdf-lib (docs/vendor/pdf-lib.js, copiada por dev/vendor.mjs; MIT), que se carga recién al
// tocar el botón. Nada sale de la app: los archivos se bajan con los mismos enlaces de 15 minutos de «Ver documentos».
import { DOCS, docsSinAdjuntar } from '../solicitud.js?v=20261221a';

let lib = null;
const cargarLib = async () => (lib ||= await import('../../vendor/pdf-lib.js'));

const A4 = [595.28, 841.89];
const MARGEN = 36;

/** Lo que la tipografía estándar (WinAnsi) no puede escribir se cambia por «?», para que un nombre raro no corte todo. */
function seguro(fuente, t) {
  let out = '';
  for (const c of String(t ?? '')) {
    try { fuente.encodeText(c); out += c; } catch { out += '?'; }
  }
  return out;
}

/** Corta un texto en renglones que entren en `ancho`. */
function renglones(fuente, t, tam, ancho) {
  const out = [];
  let linea = '';
  for (const p of seguro(fuente, t).split(/\s+/).filter(Boolean)) {
    const prueba = linea ? `${linea} ${p}` : p;
    if (fuente.widthOfTextAtSize(prueba, tam) <= ancho || !linea) linea = prueba;
    else { out.push(linea); linea = p; }
  }
  if (linea) out.push(linea);
  return out;
}

const fecha = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f ?? '')) ? String(f).split('-').reverse().join('/') : String(f ?? ''));
const num = (n) => { const v = String(n ?? '').replace(/\D/g, ''); return v ? Number(v).toLocaleString('es-AR') : ''; };
const plata = (n) => `$ ${Number(n || 0).toLocaleString('es-AR')}`;
const CATEGORIAS = { dependencia: 'Relación de dependencia', monotributo: 'Monotributista', inscripto: 'Responsable inscripto' };
const SEMAFORO = { verde: 'Verde', amarillo: 'Amarillo', rojo: 'Rojo', sin_datos: 'Sin antecedentes' };
const cuit = (c) => { const v = String(c ?? '').replace(/\D/g, ''); return v.length === 11 ? `${v.slice(0, 2)}-${v.slice(2, 10)}-${v.slice(10)}` : String(c ?? ''); };

/**
 * Todo lo que quedó registrado del cliente en la solicitud (pedido de la persona del 21/12/2026: son los datos que hacen
 * falta para armar la ficha del cliente). Solo se escribe lo que tiene valor; nada se inventa ni se completa.
 */
function escribirDatosCliente(sol, escribir, aire, negrita) {
  const d = sol.datos || {};
  const juridica = d.persona === 'juridica';
  const campo = (rotulo, valor) => { if (valor !== undefined && valor !== null && String(valor).trim() !== '') escribir(`${rotulo}: ${valor}`, { sangria: 8 }); };
  const domicilio = d.dom_calle !== undefined
    ? [[d.dom_calle, d.dom_numero].filter(Boolean).join(' '), d.dom_piso && `Piso ${d.dom_piso}`, d.dom_depto && `Depto. ${d.dom_depto}`, d.dom_cp && `CP ${d.dom_cp}`,
      d.dom_localidad, d.dom_departamento && `Dpto. ${d.dom_departamento}`, d.dom_provincia].filter(Boolean).join(', ')
    : d.domicilio;

  escribir('Datos del cliente', { tam: 12, f: negrita });
  campo(juridica ? 'Razón social' : 'Apellido y nombre', sol.denominacion);
  campo('CUIT / CUIL', cuit(sol.cuit));
  if (sol.semaforo) campo('Situación en el BCRA', SEMAFORO[sol.semaforo] || sol.semaforo);
  if (juridica) {
    campo('Representante', d.representante_nombre);
    campo('DNI del representante', num(d.representante_dni));
    campo('Cargo del representante', d.representante_cargo);
  } else {
    campo('DNI', num(d.dni));
    campo('Nacionalidad', d.nacionalidad);
    campo('Fecha de nacimiento', fecha(d.nacimiento));
    if (d.estado_civil) campo('Estado civil', { casado: 'Casado/a', soltero: 'Soltero/a', viudo: 'Viudo/a', divorciado: 'Divorciado/a' }[d.estado_civil] || d.estado_civil);
    if (d.estado_civil === 'casado') {
      campo('Matrimonio', [d.matrimonio_lugar, fecha(d.matrimonio_fecha)].filter(Boolean).join(', '));
      campo('Cónyuge', d.conyuge_nombre);
      campo('DNI del cónyuge', num(d.conyuge_dni));
      campo('Nacionalidad del cónyuge', d.conyuge_nacionalidad);
      campo('Nacimiento del cónyuge', fecha(d.conyuge_nacimiento));
      campo('Domicilio del cónyuge', d.conyuge_domicilio);
    }
  }
  campo(juridica ? 'Sede social' : 'Domicilio real', domicilio);
  campo('Celular', sol.cliente);
  if (d.asociado === true || d.asociado === false) campo('Asociado a la Mutual', d.asociado ? 'Sí' : 'No');

  aire();
  escribir('Trabajo e ingresos', { tam: 12, f: negrita });
  campo('Categoría', CATEGORIAS[sol.categoria] || sol.categoria);
  campo('Categoría del monotributo', d.monotributo_categoria);
  campo('Empleo, profesión o actividad', d.actividad);
  if (Number(sol.ingreso) > 0) {
    campo('Ingreso mensual declarado', plata(sol.ingreso));
    if (Number(sol.relacion) > 0) campo('La cuota representa', `${Number(sol.relacion).toLocaleString('es-AR', { maximumFractionDigits: 1 })} % del ingreso`);
  }

  if (d.cbu || d.alias || d.cuenta) {
    aire();
    escribir('Cuenta para el desembolso', { tam: 12, f: negrita });
    campo('CBU o CVU', d.cbu);
    campo('Alias', d.alias);
    if (d.cuenta === 'propia') campo('Titular', 'Propia del cliente');
    if (d.cuenta === 'terceros') {
      campo('Titular', 'Cuenta de un tercero');
      campo('Nombre del titular', d.cuenta_titular);
      campo('CUIT / CUIL del titular', cuit(d.cuenta_cuit));
      campo('Relación con el cliente', d.cuenta_relacion);
    }
  }
  if (d.notas) {
    aire();
    escribir('Notas y aclaraciones de la agencia', { tam: 12, f: negrita });
    escribir(d.notas, { sangria: 8 });
  }
}

/**
 * El PDF de una solicitud. `sol`: la fila de solicitudes_credito; `archivos`: lo que devuelve documentosSolicitud
 * ([{slot, nombre, tipo, url}]); `bajar(url)`: Uint8Array del archivo. Devuelve { bytes, problemas: [nombre…] }.
 */
export async function pdfSolicitud(sol, archivos, bajar, { hoy = '' } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await cargarLib();
  const doc = await PDFDocument.create();
  doc.setTitle(`Solicitud de crédito - ${sol.denominacion || sol.cuit || ''}`);
  doc.setProducer('Asociación Mutual Bell');
  const normal = await doc.embedFont(StandardFonts.Helvetica), negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const orden = Object.keys(DOCS);
  const lista = [...archivos].sort((a, b) => orden.indexOf(a.slot) - orden.indexOf(b.slot));

  // Carátula: quién, qué crédito, los datos registrados del cliente, qué documentos vienen y cuáles faltan.
  // Si los datos no entran en una hoja, sigue en otra (la carátula puede ocupar más de una página).
  let caratula = doc.addPage(A4);
  let y = A4[1] - MARGEN - 10;
  const escribir = (t, { tam = 10, f = normal, gris = false, sangria = 0 } = {}) => {
    for (const r of renglones(f, t, tam, A4[0] - 2 * MARGEN - sangria)) {
      if (y < MARGEN) { caratula = doc.addPage(A4); y = A4[1] - MARGEN - 10; }
      caratula.drawText(r, { x: MARGEN + sangria, y, size: tam, font: f, color: gris ? rgb(0.35, 0.35, 0.35) : rgb(0, 0, 0) });
      y -= tam * 1.45;
    }
  };
  escribir('Solicitud de aprobación de crédito', { tam: 16, f: negrita }); y -= 4;
  escribir(`${sol.denominacion || ''} · CUIT ${sol.cuit || ''}`, { tam: 12, f: negrita });
  escribir(`Agencia: ${sol.agencia || ''} · Vehículo: ${sol.vehiculo || ''} (${sol.anio || ''})`);
  escribir(`Crédito: $ ${Number(sol.monto || 0).toLocaleString('es-AR')} en ${sol.cuotas} cuotas de $ ${Number(sol.cuota || 0).toLocaleString('es-AR')}`);
  if (hoy) escribir(`Armado el ${hoy.split('-').reverse().join('/')} desde el panel de la Mutual.`, { gris: true });
  y -= 10;
  escribirDatosCliente(sol, escribir, () => { y -= 10; }, negrita);
  y -= 10;
  escribir('Documentos', { tam: 12, f: negrita });
  const vacios = docsSinAdjuntar({ categoria: sol.categoria, anio: sol.anio, archivos: lista });
  for (const k of orden) {
    const xs = lista.filter((a) => a.slot === k);
    if (!xs.length) continue;
    escribir(`${DOCS[k].titulo}: ${xs.length} ${xs.length === 1 ? 'archivo' : 'archivos'}`, { sangria: 8 });
  }
  if (!lista.length) escribir('La agencia no adjuntó documentos.', { sangria: 8 });
  if (vacios.length) { y -= 6; escribir(`Sin adjuntar: ${vacios.map((k) => DOCS[k]?.titulo || k).join('; ')}.`, { gris: true }); }

  // Cada documento, con un rótulo arriba de la página que dice de qué casillero es.
  const rotulo = (pag, a) => {
    const t = seguro(normal, `${DOCS[a.slot]?.titulo || a.slot} · ${a.nombre}`).slice(0, 140);
    const [w, h] = [pag.getWidth(), pag.getHeight()];
    pag.drawRectangle({ x: 0, y: h - 16, width: w, height: 16, color: rgb(1, 1, 1), opacity: 0.85 });
    pag.drawText(t, { x: 8, y: h - 11, size: 7.5, font: normal, color: rgb(0.25, 0.25, 0.25) });
  };
  const problemas = [];
  for (const a of lista) {
    try {
      const bytes = await bajar(a.url);
      const esPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
      if (esPdf) {
        const otro = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pags = await doc.copyPages(otro, otro.getPageIndices());
        pags.forEach((p, i) => { doc.addPage(p); if (i === 0) rotulo(p, a); });
      } else {
        const img = await doc.embedJpg(bytes);
        const pag = doc.addPage(A4);
        const esc = Math.min((A4[0] - 2 * MARGEN) / img.width, (A4[1] - 2 * MARGEN - 16) / img.height, 1);
        const w = img.width * esc, h = img.height * esc;
        pag.drawImage(img, { x: (A4[0] - w) / 2, y: (A4[1] - 16 - h) / 2, width: w, height: h });
        rotulo(pag, a);
      }
    } catch (e) {
      console.error('pdfSolicitud', a.slot, e);
      problemas.push(a.nombre);
      const pag = doc.addPage(A4);
      rotulo(pag, a);
      pag.drawText(seguro(normal, `No se pudo incluir «${a.nombre}». Abrilo aparte desde «Ver documentos».`), { x: MARGEN, y: A4[1] / 2, size: 11, font: normal });
    }
  }
  return { bytes: await doc.save(), problemas };
}

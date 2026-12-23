// Hojas que acompañan al contrato de prenda (pedido de la persona, 09/12/2026), en A4 y en papel común; desde el
// 23/12/2026 van en un PDF propio (acompanan.js). Hoja 1: «HOJA A CONTINUACION CONTRATO DE PRENDA CON REGISTRO», con la cláusula de prohibición de
// vender. Hoja 2: «ANEXO DE PRENDA CON REGISTRO PARA SALVAR CORRECCIONES», en blanco para escribir a mano.
// El texto es el del modelo de la Mutual, al pie de la letra; cada cosa va en el mismo lugar de la hoja que en el modelo (Word,
// hoja carta). Del crédito salen solo el deudor y el vehículo. Quién firma por la Mutual y quiénes certifican (nombre, cargo y
// DNI) NO están en el código, porque el repositorio es público: vienen de ajustes_agencias.firmantes (panel máster → Parámetros).
// Lo que falta queda en blanco: no se inventa nada.
let lib = null;
const cargarLib = async () => (lib ||= await import('../../vendor/pdf-lib.js'));

const A4 = [595.28, 841.89];
const BLANCO = '........................';
const limpio = (v) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t === '-' ? '' : t; };
/** «12533695» → «12.533.695»; lo que no son solo cifras queda como se escribió. */
const dniLindo = (v) => { const t = limpio(v), d = t.replace(/[.\s]/g, ''); return /^\d{6,9}$/.test(d) ? Number(d).toLocaleString('es-AR') : t; };

/** Los firmantes como los guarda el panel, con todo lo que falte en blanco. */
export function firmantesDe(f) {
  const x = f && typeof f === 'object' ? f : {}, pr = x.presidente && typeof x.presidente === 'object' ? x.presidente : {};
  const c = Array.isArray(x.certifican) ? x.certifican : [];
  const uno = (o) => ({ nombre: limpio(o?.nombre), dni: dniLindo(o?.dni) });
  return { presidente: { ...uno(pr), cargo: limpio(pr.cargo) }, certifican: [uno(c[0]), uno(c[1])] };
}
/** Lo que va a salir en blanco de las firmas, para avisarlo en pantalla. */
export function faltanFirmantes(f) {
  const x = firmantesDe(f), r = [];
  if (!x.presidente.nombre) r.push('quién firma por la Mutual'); if (!x.presidente.cargo) r.push('su cargo'); if (!x.presidente.dni) r.push('su DNI');
  x.certifican.forEach((c, i) => { if (!c.nombre || !c.dni) r.push(`${i ? 'segunda' : 'primera'} persona que certifica`); });
  return r;
}

/** Del crédito: solo el deudor y el vehículo (ver nuevosDatos en prendaforms.js). */
export function datosHojas(p) {
  const v = p.vehiculo || {};
  return { deudor: limpio(p.deudor?.nombre), dominio: limpio(v.dominio).toUpperCase(), automotor: [limpio(v.marca), limpio(v.modelo)].filter(Boolean).join(' '), tipo: limpio(v.tipo) };
}

// La cláusula, tal cual el modelo; la parte en negrita va en el segundo trozo.
const CLAUSULA = [
  ['El Deudor no podrá comprometer la venta, ni desprenderse de la posesión por cualquier forma, ni de la tenencia, ni ceder derechos total o parcialmente, ni transferir, ni cambiar el lugar de radicación del vehiculo gravado con prenda, sin la previa y expresa autorización del ACREEDOR. La violación de la presente cláusula facultará al ACREEDOR a considerar las cuotas que estuvieren pendientes de pago del préstamo como vencidas, impagas y exigibles, y a iniciar la correspondiente ejecución prendaria, solicitando el secuestro de la unidad gravada de quien la tuviese.', false],
  ['Además, en concepto de multa, se devengarán intereses punitorios a calcular sobre el total del capital motivo de la ejecución, a una tasa del 2% (dos por ciento) mensual.', true],
  ['Las partes acuerdan que tal incumplimiento se verificará, en caso que, ante el requerimiento del ACREEDOR, por medio fehaciente (telegrama, carta documento, etc.), el DEUDOR no ponga a disposición - en el domicilio que indique el ACREEDOR - el bien prendado dentro de las 72 (setenta y dos) horas de recibir tal requerimiento.', false],
];

/**
 * Agrega las dos hojas al final de un PDF (`bytes`; null: arma uno nuevo, solo con ellas) y lo devuelve. `p`: los datos de la pantalla de
 * revisión; `firmantes`: ajustes_agencias.firmantes.
 */
export async function agregarHojas(bytes, p, firmantes) {
  const { PDFDocument, StandardFonts, rgb } = await cargarLib();
  const doc = bytes ? await PDFDocument.load(bytes) : await PDFDocument.create();
  const [fn, fb, fi] = await Promise.all([StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique].map((f) => doc.embedFont(f)));
  const x = datosHojas(p), F = firmantesDe(firmantes), pr = F.presidente, [c1, c2] = F.certifican;
  const negro = rgb(0, 0, 0), [, H] = A4;
  const seguro = (s) => [...String(s)].map((c) => { try { fn.encodeText(c); return c; } catch { return '?'; } }).join('');

  const hoja = () => {
    const pg = doc.addPage(A4);
    // Un dato largo achica la letra para no salirse de su lugar. Devuelve el ancho escrito.
    const texto = (s, px, base, { f = fn, tam = 9.8, max = 500 } = {}) => {
      const v = seguro(s); if (!v) return 0;
      let n = tam;
      while (n > 5 && f.widthOfTextAtSize(v, n) > max) n -= 0.25;
      pg.drawText(v, { x: px, y: H - base, size: n, font: f, color: negro });
      return f.widthOfTextAtSize(v, n);
    };
    const centrado = (s, medio, base, o = {}) => {
      const f = o.f || fn, v = seguro(s); let n = o.tam || 9.8;
      while (n > 5 && f.widthOfTextAtSize(v, n) > (o.max || 500)) n -= 0.25;
      texto(v, medio - f.widthOfTextAtSize(v, n) / 2, base, { ...o, tam: n });
    };
    const raya = (x1, x2, alto, grosor = 0.8) => pg.drawLine({ start: { x: x1, y: H - alto }, end: { x: x2, y: H - alto }, thickness: grosor, color: negro });
    const puntos = (x1, x2, alto) => pg.drawLine({ start: { x: x1, y: H - alto }, end: { x: x2, y: H - alto }, thickness: 0.9, color: negro, dashArray: [0.9, 1] });
    const caja = (x1, x2, arriba, abajo) => pg.drawRectangle({ x: x1, y: H - abajo, width: x2 - x1, height: abajo - arriba, borderColor: negro, borderWidth: 0.9 });
    // Párrafo justificado con trozos en negrita; la última línea va sin justificar. Devuelve la altura de la última línea.
    const parrafo = (trozos, izq, der, base, salto, tam) => {
      const palabras = trozos.flatMap(([t, b]) => seguro(t).split(' ').filter(Boolean).map((w) => ({ w, f: b ? fb : fn })));
      const ancho = (o) => o.f.widthOfTextAtSize(o.w, tam), esp = fn.widthOfTextAtSize(' ', tam), W = der - izq;
      const lineas = [[]];
      for (const o of palabras) {
        const l = lineas.at(-1), usado = l.reduce((a, q) => a + ancho(q), 0) + esp * l.length;
        if (l.length && usado + ancho(o) > W) lineas.push([o]); else l.push(o);
      }
      lineas.forEach((l, i) => {
        const libre = W - l.reduce((a, q) => a + ancho(q), 0);
        const sep = i === lineas.length - 1 || l.length < 2 ? esp : libre / (l.length - 1);
        let px = izq;
        for (const o of l) { pg.drawText(o.w, { x: px, y: H - (base + i * salto), size: tam, font: o.f, color: negro }); px += ancho(o) + sep; }
      });
      return base + (lineas.length - 1) * salto;
    };
    return { texto, centrado, raya, puntos, caja, parrafo };
  };

  /** Lo que tienen igual las dos hojas: las firmas, el pie del acreedor, las dos certificaciones y quiénes certifican. */
  const firmas = (h, m) => {
    const { texto, centrado, puntos, caja } = h, s = m.escala;
    puntos(m.izq[0], m.izq[1], m.linea); puntos(m.der[0], m.der[1], m.linea);
    const cI = (m.izq[0] + m.izq[1]) / 2 + m.corrI, cD = (m.der[0] + m.der[1]) / 2 + m.corrD;
    centrado('FIRMA ACREEDOR', cI, m.firma, { f: fb, tam: 9.8 * s });
    centrado('FIRMA DEUDOR', cD, m.firma, { f: fb, tam: 9.8 * s });
    centrado('Asoc. Mutual Bell', cI, m.pie[0], { f: fb, tam: 7.2 * s });
    centrado('CUIT N° 30-62154758-1 / Bv. Colon 135 BELL VILLE', cI, m.pie[1], { tam: 5.4 * s });
    centrado(pr.nombre || BLANCO, cI, m.pie[2], { f: fb, tam: 7.2 * s, max: 150 });
    centrado(`${pr.cargo || BLANCO} / DNI ${pr.dni || BLANCO}`, cI, m.pie[3], { f: fb, tam: 7.2 * s, max: 150 });
    caja(m.caja[0], m.caja[1], m.c1[0], m.c1[1]);
    texto('Certificamos que la firma correspondiente a Acreedor Asociación Mutual,', m.caja[0] + 1.7, m.c1t[0], { f: fi, tam: 8.1 * s });
    texto(`${pr.nombre || BLANCO}, DNI ${pr.dni || BLANCO}, ${pr.cargo || BLANCO}, es Auténtica.`, m.caja[0] + 1.7, m.c1t[1], { f: fi, tam: 8.1 * s, max: m.caja[1] - m.caja[0] - 4 });
    caja(m.caja[0], m.caja[1], m.c2[0], m.c2[1]);
    m.deudor(texto);
    for (const [c, medio] of [[c1, cI], [c2, cD]]) {
      centrado(c.nombre || BLANCO, medio, m.cert[0], { f: fb, tam: 9.8 * s, max: 200 });
      centrado(`DNI ${c.dni || BLANCO}`, medio, m.cert[1], { f: fb, tam: 9.8 * s });
    }
  };

  // ── Hoja 1: hoja a continuación, con la cláusula ──
  {
    const h = hoja(), { texto, centrado, raya, parrafo } = h, t = 'HOJA A CONTINUACION CONTRATO DE PRENDA CON REGISTRO';
    const wt = fb.widthOfTextAtSize(t, 9.8);
    centrado(t, 304.9, 65.0, { f: fb, tam: 9.8 }); raya(304.9 - wt / 2, 304.9 + wt / 2, 66.6);
    texto('ACREEDOR:', 53.4, 93.6, { f: fb }); texto('Asociación Mutual Bell', 116.4, 93.6, { f: fb });
    texto('DEUDOR:', 53.4, 116.4); texto(x.deudor, 116.4, 116.4, { f: fb, max: 440 });
    texto('DOMINIO:', 53.4, 130.7); texto(x.dominio, 116.4, 130.7, { f: fb, max: 440 });
    texto('CLAUSULA ADICIONAL:', 53.4, 159.2);
    texto('CLAUSULA PROHIBICION DE VENDER', 53.4, 173.6);
    parrafo(CLAUSULA, 53.4, 556.9, 188.0, 18.85, 9.8);
    firmas(h, {
      escala: 1, izq: [115.2, 252.1], der: [378.2, 496.0], linea: 447.7, corrI: 0, corrD: 0, firma: 458.6, pie: [470.0, 479.2, 489.5, 498.6],
      caja: [51.5, 378.2], c1: [515.7, 544.2], c1t: [526.4, 540.8], c2: [558.5, 587.0], cert: [655.0, 669.2],
      // En el modelo, «es Auténtica.» va más a la derecha, como para escribir el nombre en el medio.
      deudor: (tx) => { tx('Certificamos que la firma correspondiente Deudor,', 53.2, 569.3, { f: fi, tam: 8.1 }); tx('es Auténtica.', 253.7, 569.3, { f: fi, tam: 8.1 }); },
    });
  }

  // ── Hoja 2: anexo para salvar correcciones (el resto de la hoja queda libre para escribir) ──
  {
    const h = hoja(), { texto, centrado, raya } = h, t = 'ANEXO DE PRENDA CON REGISTRO PARA SALVAR CORRECCIONES';
    const wt = fb.widthOfTextAtSize(t, 8.9);
    centrado(t, 282.7, 64.1, { f: fb, tam: 8.9 }); raya(282.7 - wt / 2, 282.7 + wt / 2, 65.5, 0.6);
    texto('ACREEDOR:', 53.4, 90.6, { f: fb, tam: 9.7 }); texto('Asociación Mutual Bell', 119.4, 90.6, { f: fb, tam: 9.7 });
    for (const [r, v, base] of [['DEUDOR:', x.deudor, 111.2], ['AUTOMOTOR:', x.automotor, 124.2], ['TIPO:', x.tipo, 137.2], ['DOMINIO:', x.dominio, 150.2]]) {
      texto(r, 53.3, base, { f: fb, tam: 8.9 });
      texto(v, 119.4, base, { f: fb, tam: 8.9, max: 430 });
    }
    firmas(h, {
      escala: 0.91, izq: [117.6, 234.4], der: [349.4, 456.0], linea: 529.1, corrI: 0.3, corrD: 0, firma: 539.0, pie: [549.2, 557.6, 567.0, 575.3],
      caja: [51.5, 349.2], c1: [590.8, 616.8], c1t: [600.6, 613.6], c2: [629.7, 655.6], cert: [717.2, 730.2],
      deudor: (tx) => tx('Certificamos que la firma correspondiente Deudor, es Auténtica', 53.0, 639.5, { f: fi, tam: 7.4 }),
    });
  }
  return doc.save();
}

/**
 * Constancia de inscripción de la Mutual en ARCA (pedido de la persona del 21/12/2026: se imprime con cada contrato de prenda).
 * Es un documento institucional (sin datos de personas) que ARCA renueva cada mes: el archivo `constancia-arca.pdf` se reemplaza
 * por el nuevo y se actualiza `VIGENCIA_CONSTANCIA` (la fecha «Vigencia … a» que figura en la constancia).
 */
export const VIGENCIA_CONSTANCIA = '2027-01-20';
export async function cargarConstancia() {
  const r = await fetch(new URL('./constancia-arca.pdf', import.meta.url), { cache: 'no-cache' });
  if (!r.ok) throw new Error('constancia');
  return new Uint8Array(await r.arrayBuffer());
}
/** Agrega la constancia al final de un PDF. */
export async function agregarConstancia(bytes, constancia) {
  const { PDFDocument } = await cargarLib();
  const doc = await PDFDocument.load(bytes), cons = await PDFDocument.load(constancia);
  for (const pg of await doc.copyPages(cons, cons.getPageIndices())) doc.addPage(pg);
  return doc.save();
}

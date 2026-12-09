// Solicitud de ayuda económica y recibo con pedido de depósito (pedido de la persona, 09/12/2026): salen con los CONTRATOS,
// en otro PDF de dos hojas A4 que se imprime en papel común. Hoja 1: la solicitud (destino de los fondos, a completar a mano).
// Hoja 2: el recibo de los fondos y el pedido de depósito en cuenta propia o de un tercero.
// El texto es el del modelo de la Mutual (con tres erratas corregidas a pedido de la persona, 09/12/2026), en el mismo lugar
// de la hoja que en el modelo. El número que el modelo tiene arriba del título queda siempre en blanco (pedido de la persona). Los datos salen de la solicitud; lo que no está queda en blanco.
let lib = null;
const cargarLib = async () => (lib ||= await import('../../vendor/pdf-lib.js'));

const limpio = (v) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t === '-' ? '' : t; };
const numero = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
const conPuntos = (v) => { const d = limpio(v).replace(/\D/g, ''); return d ? Number(d).toLocaleString('es-AR') : ''; };
/** «3.000.000,00» (hoja 1, como el modelo). */
const conCentavos = (n) => (n ? n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
/** «3.000.000» (hoja 2, como el modelo); con centavos solo si los tiene. */
const sinCentavos = (n) => (n ? n.toLocaleString('es-AR', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }) : '');

/** «2026-12-09» → «9/12/2026», como en el modelo (vacío si la fecha no es válida). */
export function fechaCorta(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${+m[3]}/${+m[2]}/${m[1]}` : '';
}

/** «27-30347359-4» (lo que no es un CUIT de 11 cifras queda como vino). */
export function cuitConGuiones(c) {
  const d = String(c ?? '').replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : limpio(c);
}
/** CUIT de una empresa (30, 33, 34) o CUIL de una persona. */
const rotuloCuit = (c) => (/^3[034]/.test(String(c ?? '').replace(/\D/g, '')) ? 'CUIT' : 'CUIL');

/**
 * La cuenta para el depósito, a partir de lo que cargó la agencia en la solicitud (`x`: la fila de solicitudes_credito).
 * El titular sale solo si la agencia dijo de quién es la cuenta. El banco y el N° de cuenta no se piden en la solicitud.
 */
export function depositoDeSolicitud(x) {
  const d = x?.datos || {};
  const cbu = String(d.cbu ?? '').replace(/\D/g, ''), alias = limpio(d.alias);
  const quien = (nombre, cuit) => {
    const n = limpio(nombre), c = String(cuit ?? '').replace(/\D/g, '');
    return [n, c ? `${rotuloCuit(c)} ${cuitConGuiones(c)}` : ''].filter(Boolean).join(' - ');
  };
  const titular = !(cbu || alias) ? '' : d.cuenta === 'propia' ? quien(x.denominacion, x.cuit) : d.cuenta === 'terceros' ? quien(d.cuenta_titular, d.cuenta_cuit) : '';
  return { cta: '', cbu, alias, banco: '', titular };
}

/**
 * Código del banco según el CBU (las 3 primeras cifras son el número de la entidad en el BCRA). Un CVU (empieza con 000)
 * es de una billetera, no de un banco: 0.
 */
export function codigoBancoCbu(cbu) {
  const d = String(cbu ?? '').replace(/\D/g, '');
  return d.length === 22 && !d.startsWith('000') ? Number(d.slice(0, 3)) : 0;
}
/** El nombre del banco del CBU, buscado en la lista de bancos del BCRA ([{codigo, nombre}]); vacío si no está. */
export function bancoDelCbu(cbu, entidades) {
  const cod = codigoBancoCbu(cbu);
  const e = cod && Array.isArray(entidades) ? entidades.find((x) => x?.codigo === cod) : null;
  return e ? limpio(e.nombre) : '';
}

/** Lo que va en las dos hojas, a partir de los datos de la pantalla de revisión de los contratos (ver nuevosDatos). */
export function datosRecibo(p) {
  const d = p.deudor || {}, dep = p.deposito || {};
  const calle = [limpio(d.calle), limpio(d.numero)].filter(Boolean).join(' ');
  const resto = [limpio(d.piso) && `piso ${limpio(d.piso)}`, limpio(d.dep) && `dpto. ${limpio(d.dep)}`].filter(Boolean).join(' ');
  const monto = numero(p.monto);
  const cbu = limpio(dep.cbu), alias = limpio(dep.alias);
  return {
    lugar: limpio(p.lugar) || 'Bell Ville', fecha: fechaCorta(p.fecha),
    socio: limpio(d.nombre), dni: conPuntos(d.dni),
    domicilio: calle ? [calle, resto].filter(Boolean).join(', ') : limpio(d.domicilio), localidad: limpio(d.localidad),
    montoLargo: conCentavos(monto), montoCorto: sinCentavos(monto), cuotas: numero(p.cuotas) ? String(Math.round(numero(p.cuotas))) : '',
    // En la tabla del modelo no hay renglón para el alias: va en el del CBU.
    cta: limpio(dep.cta), cbu: [cbu, alias && `Alias: ${alias}`].filter(Boolean).join('   '), banco: limpio(dep.banco), titular: limpio(dep.titular),
  };
}

/** Lo que va a quedar en blanco, para avisarlo en pantalla (el N° de cuenta casi nunca se tiene: no se avisa). */
export function faltanRecibo(p) {
  const x = datosRecibo(p);
  return [['socio', 'nombre del asociado'], ['dni', 'DNI'], ['domicilio', 'domicilio'], ['localidad', 'localidad'], ['fecha', 'fecha'],
    ['montoLargo', 'monto de la ayuda económica'], ['cuotas', 'cantidad de cuotas'], ['cbu', 'CBU o alias'], ['banco', 'banco'], ['titular', 'titular de la cuenta']]
    .filter(([k]) => !x[k]).map(([, t]) => t);
}

// Medidas del modelo (Word, hoja carta), en puntos desde el borde izquierdo y desde arriba: cada texto va donde estaba.
const A4 = [595.28, 841.89];

/** Las dos hojas A4. Devuelve los bytes del PDF. */
export async function armarRecibo(p) {
  const [{ PDFDocument, StandardFonts, rgb }, { ESCUDO_AMB }] = await Promise.all([cargarLib(), import('./escudo-amb.js?v=20261209c')]);
  const doc = await PDFDocument.create();
  const x = datosRecibo(p);
  doc.setTitle(`Solicitud de ayuda económica y recibo - ${x.socio}`);
  doc.setProducer('Asociación Mutual Bell');
  const [fn, fb, fbi] = await Promise.all([StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaBoldOblique].map((f) => doc.embedFont(f)));
  const escudo = await doc.embedPng(ESCUDO_AMB);
  const negro = rgb(0, 0, 0), [W, H] = A4;
  const seguro = (s) => [...String(s)].map((c) => { try { fn.encodeText(c); return c; } catch { return '?'; } }).join('');

  const hoja = () => {
    const pg = doc.addPage(A4);
    // Un dato largo achica la letra para no salirse de su lugar.
    const texto = (s, px, base, { f = fn, tam = 10.5, max = W - px - 40 } = {}) => {
      const v = seguro(s); if (!v) return 0;
      let n = tam;
      while (n > 6 && f.widthOfTextAtSize(v, n) > max) n -= 0.25;
      pg.drawText(v, { x: px, y: H - base, size: n, font: f, color: negro });
      return f.widthOfTextAtSize(v, n);
    };
    const centrado = (s, medio, base, o = {}) => texto(s, medio - (o.f || fn).widthOfTextAtSize(seguro(s), o.tam || 10.5) / 2, base, o);
    const raya = (x1, x2, alto, grosor = 0.9) => pg.drawLine({ start: { x: x1, y: H - alto }, end: { x: x2, y: H - alto }, thickness: grosor, color: negro });
    const vertical = (px, a1, a2) => pg.drawLine({ start: { x: px, y: H - a1 }, end: { x: px, y: H - a2 }, thickness: 0.9, color: negro });
    const imagen = (px, arriba, w, h) => pg.drawImage(escudo, { x: px, y: H - arriba - h, width: w, height: h });
    // Renglón de puntos para completar a mano, hasta `hasta`.
    const puntos = (px, base, hasta, tam = 10.5) => {
      const n = Math.max(0, Math.floor((hasta - px) / fn.widthOfTextAtSize('.', tam)));
      texto('.'.repeat(n), px, base, { tam, max: hasta - px + 1 });
    };
    return { texto, centrado, raya, vertical, imagen, puntos };
  };

  // ── Hoja 1: solicitud de ayuda económica ──
  {
    const { texto, raya, imagen, puntos, centrado } = hoja();
    texto('SOLICITUD DE AYUDA ECONOMICA MUTUAL', 46.6, 105.6, { f: fbi, tam: 16, max: 400 });
    imagen(456.4, 79.9, 66.2, 49.0);
    texto(`${x.lugar.toUpperCase()},`, 45.8, 136.0, { max: 112 });
    texto(x.fecha, 162.6, 136.0);
    texto('Al Consejo Directivo de la Asociación Mutual Bell:', 45.8, 165.2);
    texto('Solicito aquí la ayuda económica de', 45.8, 194.5);
    if (x.montoLargo) texto(`$ ${x.montoLargo}`, 245.3, 194.5, { max: 250 });
    texto('A devolver en', 45.8, 209.2);
    texto(x.cuotas, 162.6, 209.2, { max: 76 });
    texto('cuotas mensuales, a la tasa', 245.3, 209.2);
    texto('efectiva vigente de la que soy informado en este acto y acepto expresamente.', 45.8, 223.8);
    texto('Todo ello de conformidad con las disposiciones legales, estatutarias y reglamentarias', 45.8, 253.1);
    texto('vigentes, las que declaro conocer y cuya aceptación ratifico.', 45.8, 267.7);
    // El destino de los fondos queda para completar a mano (pedido de la persona).
    const w = texto('Declaro que los fondos de la ayuda económica serán destinados a', 45.8, 311.6);
    puntos(45.8 + w + 4, 311.6, 442);
    puntos(45.8, 326.3, 442);
    for (const [r, v, base] of [['SOCIO', x.socio, 384.8], ['DNI', x.dni, 399.5], ['DOMICILIO', x.domicilio, 414.1], ['LOCALIDAD', x.localidad, 428.8]]) {
      texto(r, 58.8, base, { tam: 10 });
      texto(v, 162.5, base, { tam: 10, max: 380 });
    }
    raya(160.6, 443.8, 490.8);
    centrado('Firma', 302.2, 500.6, { tam: 8 });
  }

  // ── Hoja 2: recibo y pedido de depósito ──
  {
    const { texto, raya, vertical, imagen, centrado } = hoja();
    texto('Asociación Mutual Bell', 59.3, 111.2, { f: fbi, tam: 13.4 });
    texto('Matrícula del I.N.A.E.S.  Nº 447', 58.7, 124.6, { tam: 9.6 });
    texto('Bv. Colón 135 - X2550GNB - Bell Ville - Pcia. de Córdoba', 58.7, 139.2, { tam: 9.6 });
    texto('E-mail: asociacionmutualbell@arnet.com.ar', 58.7, 153.8, { tam: 9.6 });
    texto('Tel. (03537) – 426433 – 427587 – 424697', 58.7, 168.5, { tam: 9.6 });
    imagen(384.5, 98.0, 66.2, 49.0);
    const w1 = texto('RECIBO.', 59.2, 226.7, { f: fb, tam: 12 });
    raya(59.2, 59.2 + w1, 228.7, 0.8);
    const w2 = texto('SOLICITUD DEPÓSITO DE FONDOS EN CUENTA PROPIA O DE TERCERO', 59.2, 241.3, { f: fb, tam: 12 });
    raya(59.2, 59.2 + w2, 243.3, 0.8);
    texto(`${x.lugar},`, 58.8, 271.3, { tam: 10 });
    texto(x.fecha, 58.8, 286.0, { tam: 10 });
    texto('En el día de la fecha, solicité ayuda económica de', 58.8, 300.6, { tam: 10 });
    texto('$', 364.4, 300.6, { tam: 10 });
    texto(x.montoCorto, 395.2, 300.6, { tam: 10, max: 140 });
    texto('en concepto de préstamo prendario instrumentado formalmente en contrato', 58.8, 315.2, { tam: 10 });
    texto('y formulario oficial 03', 58.8, 329.9, { tam: 10 });
    texto('Por este medio dejo manifestado el recibo de los fondos y seguidamente solicito', 58.8, 359.2, { tam: 10 });
    texto('a la Asociación Mutual Bell, bajo mi entera responsabilidad, que los mismos sean depositados', 58.8, 373.8, { tam: 10 });
    texto('en la cuenta que menciono a continuación:', 58.8, 388.4, { tam: 10 });
    // La tabla de la cuenta: rótulos a la izquierda, datos de la solicitud a la derecha (vacío si la agencia no los cargó).
    const L = 56.9, C = 160.5, R = 534.2, filas = [450.5, 479.8, 509.0, 538.3, 567.6];
    for (const f of filas) raya(L, R, f);
    for (const px of [L, C, R]) vertical(px, filas[0], filas.at(-1));
    [['CTA', x.cta], ['CBU', x.cbu], ['BANCO', x.banco], ['TITULAR', x.titular]].forEach(([r, v], i) => {
      const base = filas[i] + 17.7;
      centrado(r, (L + C) / 2, base, { f: fb, tam: 10 });
      texto(v, C + 9, base, { tam: 10, max: R - C - 16 });
    });
    raya(160.6, 443.8, 670.1);
    centrado('Firma', 302.2, 679.9, { tam: 8 });
  }
  return doc.save();
}

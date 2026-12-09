// Hoja interna de la Mutual (última hoja del PDF de los CONTRATOS). Sin stack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { PDFDocument } from '../../docs/vendor/pdf-lib.js';
import { datosDeSolicitud, armarFormularios, conDomicilioDelDeudor } from '../../docs/agencias/master/prendaforms.js';
import { agregarHojaInterna, liquidacionDe, cuentasInternas, datosHojaInterna, desgloseGastos } from '../../docs/agencias/master/interna.js';
import { simularCredito } from '../../docs/cobranzas/vehiculos.js';
import { htmlGenerar, htmlFaltanGen } from '../../docs/agencias/master/panel.js';

// Todo inventado. Los parámetros son como los de la Mutual: sin envío ni gestoría para las agencias.
const AJ = { gastos: { igr: 3, envio: 0, seguro: 0.1, arancel: 0.1, sellado: 1.2, redondeo: null, contratos: 20000, arancelMin: 13000, cuotaSocial: 200, administrativos: 50 } };
const sol = { agencia_id: 'a1', agencia: 'AGENCIA DE PRUEBA', cuit: '27123456784', denominacion: 'PEREZ ANA LAURA', monto: 3000000, cuotas: 12, cuota: 396360, tasa: 7, cliente: '3537123456',
  datos: { dni: '12345678', estado_civil: 'soltero', dom_calle: 'San Martín', dom_numero: '450', dom_localidad: 'Bell Ville', cbu: '0200300011000012345678', alias: 'ana.perez.mp', cuenta: 'propia' } };

test('una solicitud de agencia: los gastos se recalculan sin gestoría y dan la cuota aprobada', () => {
  const l = liquidacionDe(sol, AJ);
  assert.equal(l.coincide, true); assert.equal(l.guardada, false);
  assert.deepEqual([l.sellado, l.arancel, l.contratos, l.tfb, l.envio, l.gestoria, l.redondeo], [57076, 13000, 20000, 0, 0, 0, 924]);
  // Sobre: sellado + arancel + gestoría; caja Coty: el resto.
  assert.deepEqual(cuentasInternas(l), { total: 91000, sobre: 70076, caja: 20924 });
  // Si la cuota no da con los parámetros de hoy, se avisa.
  assert.equal(liquidacionDe({ ...sol, cuota: 400000 }, AJ).coincide, false);
});

test('una venta de la Mutual usa los gastos guardados con el crédito; si no hay, los de arranque (con gestoría)', () => {
  const g = desgloseGastos(simularCredito({ capital: 3000000, cuotas: 12, tasa: 7, g: { ...AJ.gastos, gestoria: 27000 } }));
  const guardada = liquidacionDe({ ...sol, agencia_id: '00000000-0000-0000-0000-000000000000', datos: { ...sol.datos, gastos: g } }, AJ);
  assert.equal(guardada.guardada, true); assert.equal(guardada.gestoria, 27000);
  const sinGuardar = liquidacionDe({ ...sol, agencia: 'Mutual Bell', agencia_id: '00000000-0000-0000-0000-000000000000' }, AJ);
  assert.equal(sinGuardar.gestoria, 27000); assert.equal(sinGuardar.coincide, false); // la cuota de la prueba es la de una agencia
  assert.equal(cuentasInternas({ sellado: '57.075,84', arancel: '13000', gestoria: 0 }).sobre, 70076); // como el modelo: para arriba al peso
});

test('los datos de la hoja: capital, cuotas, ficha y cuenta', () => {
  const p = conDomicilioDelDeudor(datosDeSolicitud(sol, '2026-12-09'));
  p.liquidacion = liquidacionDe(sol, AJ);
  const x = datosHojaInterna(p);
  assert.equal(x.concesionario, 'AGENCIA DE PRUEBA'); assert.equal(x.fecha, '9/12/2026'); assert.equal(x.tasa, '7,0%');
  assert.equal(x.capital, '3.000.000'); assert.equal(x.cuota, '396.360'); assert.equal(x.total, '4.756.320');
  assert.equal(x.gastos, '91.000,00'); assert.equal(x.conCapital, '3.091.000,00'); assert.equal(x.depositar, '3.000.000,00');
  assert.equal(x.dniCuit, '27-12345678-4'); assert.equal(x.estadoCivil, 'Soltero/a'); assert.equal(x.conyuge, '');
  assert.equal(x.cbu, '0200300011000012345678'); assert.equal(x.alias, 'ana.perez.mp'); assert.equal(x.celular, '3537123456');
  // Las ventas de la Mutual se guardan como «Mutual Bell · mostrador»: en la hoja va «Mutual Bell».
  assert.equal(datosDeSolicitud({ ...sol, agencia: 'Mutual Bell · mostrador' }, '2026-12-09').concesionario, 'Mutual Bell');
});

test('la hoja va al final del PDF de los contratos, en A4, también con datos vacíos', async () => {
  const p = conDomicilioDelDeudor(datosDeSolicitud(sol, '2026-12-09'));
  p.liquidacion = liquidacionDe(sol, AJ);
  const { bytes } = await armarFormularios(p, { hoy: '2026-12-09', cuales: ['a', 'b'] });
  const antes = (await PDFDocument.load(bytes)).getPageCount();
  const con = await agregarHojaInterna(bytes, p);
  const doc = await PDFDocument.load(con);
  assert.equal(doc.getPageCount(), antes + 1);
  const { width, height } = doc.getPages().at(-1).getSize();
  assert.ok(Math.abs(width - 595.28) < 0.1 && Math.abs(height - 841.89) < 0.1);
  if (process.env.GUARDAR_PDF) writeFileSync(`${process.env.GUARDAR_PDF}/contratos-con-hoja-interna.pdf`, con);
  assert.equal((await PDFDocument.load(await agregarHojaInterna(bytes, datosDeSolicitud({}, '')))).getPageCount(), antes + 1);
});

test('la revisión de los CONTRATOS muestra los gastos, el sobre y la caja, y avisa si no dan la cuota', () => {
  const p = datosDeSolicitud(sol, '2026-12-09'); p.liquidacion = liquidacionDe(sol, AJ);
  const h = htmlGenerar({ id: 'x', tipo: 'contratos', p });
  for (const k of ['concesionario', 'liquidacion.sellado', 'liquidacion.tfb', 'liquidacion.gestoria', 'liquidacion.redondeo']) assert.ok(h.includes(`data-k="ag.gen.p.${k}"`), k);
  assert.match(htmlFaltanGen({ id: 'x', tipo: 'contratos', p }), /sobre <b>\$ 70\.076,00<\/b> · caja Coty <b>\$ 20\.924,00<\/b>/);
  assert.doesNotMatch(htmlFaltanGen({ id: 'x', tipo: 'contratos', p }), /Revisá los gastos/);
  p.liquidacion = liquidacionDe({ ...sol, cuota: 400000 }, AJ);
  assert.match(htmlFaltanGen({ id: 'x', tipo: 'contratos', p }), /Revisá los gastos de la hoja interna/);
  assert.doesNotMatch(htmlFaltanGen({ id: 'x', tipo: 'prenda', p }), /Hoja interna/);
});

// Solicitud de ayuda económica y recibo (salen con los CONTRATOS). Sin stack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { PDFDocument } from '../../docs/vendor/pdf-lib.js';
import { datosDeSolicitud } from '../../docs/agencias/master/prendaforms.js';
import { armarRecibo, datosRecibo, faltanRecibo, depositoDeSolicitud, bancoDelCbu, codigoBancoCbu, fechaCorta } from '../../docs/agencias/master/recibo.js';
import { htmlGenerar, htmlFaltanGen } from '../../docs/agencias/master/panel.js';

// Datos inventados (el CBU tiene los dígitos verificadores bien).
const sol = { denominacion: 'PEREZ JUAN CARLOS', cuit: '20123456786', monto: 3000000, cuotas: 12, cuota: 380000, vehiculo: 'FORD KA', anio: 2018,
  datos: { dni: '12345678', dom_calle: 'San Martín', dom_numero: '450', dom_piso: '2', dom_depto: 'B', dom_localidad: 'Bell Ville', dom_provincia: 'Córdoba',
    cbu: '0200300011000012345678', alias: 'juan.perez.mp', cuenta: 'propia' } };
const BANCOS = [{ codigo: 11, nombre: 'BANCO DE LA NACION ARGENTINA' }, { codigo: 20, nombre: 'BANCO DE LA PROVINCIA DE CORDOBA S.A.' }];

test('los datos salen de la solicitud y van como en el modelo', () => {
  const p = datosDeSolicitud(sol, '2026-12-09');
  const x = datosRecibo(p);
  assert.equal(x.fecha, '9/12/2026'); assert.equal(x.lugar, 'Bell Ville');
  assert.equal(x.socio, 'PEREZ JUAN CARLOS'); assert.equal(x.dni, '12.345.678');
  assert.equal(x.domicilio, 'San Martín 450, piso 2 dpto. B'); assert.equal(x.localidad, 'Bell Ville');
  // La ayuda económica es el capital (lo que se entrega), no cuotas × cuota como en el contrato.
  assert.equal(x.montoLargo, '3.000.000,00'); assert.equal(x.montoCorto, '3.000.000'); assert.equal(x.cuotas, '12');
  assert.equal(x.cbu, '0200300011000012345678   Alias: juan.perez.mp');
  assert.equal(x.titular, 'PEREZ JUAN CARLOS - CUIL 20-12345678-6');
  assert.equal(x.banco, ''); assert.equal(x.cta, '');
  assert.deepEqual(faltanRecibo(p), ['banco']);
  assert.equal(fechaCorta('2026-1-9'), '');
});

test('la cuenta: de un tercero, sin decir de quién es, o sin cuenta', () => {
  const tercero = depositoDeSolicitud({ ...sol, datos: { cbu: '0110000000000000000000', cuenta: 'terceros', cuenta_titular: 'ACME SA', cuenta_cuit: '30712345678' } });
  assert.equal(tercero.titular, 'ACME SA - CUIT 30-71234567-8');
  assert.equal(depositoDeSolicitud({ ...sol, datos: { cbu: '0110000000000000000000' } }).titular, '');
  const nada = depositoDeSolicitud({ ...sol, datos: { cuenta: 'propia' } });
  assert.deepEqual(nada, { cta: '', cbu: '', alias: '', banco: '', titular: '' });
  // Sin cuenta, todo eso queda en blanco y se avisa.
  const p = datosDeSolicitud({ ...sol, datos: { dni: '12345678' } }, '2026-12-09');
  assert.deepEqual(faltanRecibo(p), ['domicilio', 'localidad', 'CBU o alias', 'banco', 'titular de la cuenta']);
});

test('el banco sale de las tres primeras cifras del CBU, nunca de un CVU', () => {
  assert.equal(codigoBancoCbu('0200300011000012345678'), 20);
  assert.equal(bancoDelCbu('0200300011000012345678', BANCOS), 'BANCO DE LA PROVINCIA DE CORDOBA S.A.');
  assert.equal(codigoBancoCbu('0000003100012345678901'), 0); // CVU de una billetera
  assert.equal(bancoDelCbu('0000003100012345678901', BANCOS), '');
  assert.equal(bancoDelCbu('2850000000000000000000', BANCOS), ''); // banco que no está en la lista
  assert.equal(bancoDelCbu('02003', BANCOS), '');
});

test('el PDF tiene dos hojas A4, también con datos largos o vacíos', async () => {
  const p = datosDeSolicitud(sol, '2026-12-09');
  p.deposito.banco = 'BANCO DE LA PROVINCIA DE CORDOBA S.A.';
  const bytes = await armarRecibo(p);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 2);
  for (const pg of doc.getPages()) { const { width, height } = pg.getSize(); assert.ok(Math.abs(width - 595.28) < 0.1 && Math.abs(height - 841.89) < 0.1); }
  if (process.env.GUARDAR_PDF) writeFileSync(`${process.env.GUARDAR_PDF}/solicitud-y-recibo.pdf`, bytes);
  p.deudor.nombre = 'APELLIDO MUY LARGO '.repeat(8); p.deposito.titular = 'TITULAR LARGUISIMO '.repeat(8); p.deudor.calle = '';
  assert.equal((await PDFDocument.load(await armarRecibo(p))).getPageCount(), 2);
  assert.equal((await PDFDocument.load(await armarRecibo(datosDeSolicitud({}, '')))).getPageCount(), 2);
});

test('la revisión de los CONTRATOS muestra los datos del recibo; la de la PRENDA no', () => {
  const p = datosDeSolicitud(sol, '2026-12-09');
  const contratos = htmlGenerar({ id: 'x', tipo: 'contratos', p });
  assert.ok(!contratos.includes('nroSolicitud'));
  for (const k of ['monto', 'deposito.cbu', 'deposito.alias', 'deposito.banco', 'deposito.cta', 'deposito.titular']) assert.ok(contratos.includes(`data-k="ag.gen.p.${k}"`), k);
  assert.match(contratos, /Descargar CONTRATOS y recibo/);
  assert.match(htmlFaltanGen({ id: 'x', tipo: 'contratos', p }), /En la solicitud y el recibo va a salir en blanco:<\/b> banco/);
  assert.match(htmlFaltanGen({ id: 'x', tipo: 'contratos', p: { ...p, deposito: { ...p.deposito, banco: 'BANCO' } }, bancoPuesto: true }), /tres primeras cifras del CBU/);
  const prenda = htmlGenerar({ id: 'x', tipo: 'prenda', p });
  assert.ok(!prenda.includes('ag.gen.p.deposito.'));
  assert.doesNotMatch(htmlFaltanGen({ id: 'x', tipo: 'prenda', p }), /recibo/);
});

// Hoja a continuación y anexo para salvar correcciones (al final del PDF de los CONTRATOS). Sin stack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { PDFDocument } from '../../docs/vendor/pdf-lib.js';
import { datosDeSolicitud, armarFormularios, conDomicilioDelDeudor } from '../../docs/agencias/master/prendaforms.js';
import { agregarHojas, datosHojas, firmantesDe, faltanFirmantes } from '../../docs/agencias/master/anexos.js';
import { parametrosEnTexto, leerParametros, htmlFaltanGen } from '../../docs/agencias/master/panel.js';

// Todo inventado: deudor, vehículo y firmantes.
const sol = { denominacion: 'PEREZ JUAN CARLOS', cuit: '20123456786', monto: 3000000, cuotas: 12, cuota: 380000, vehiculo: 'FORD KA', anio: 2018,
  datos: { dni: '12345678', dom_calle: 'San Martín', dom_numero: '450', dom_localidad: 'Bell Ville', dom_provincia: 'Córdoba', estado_civil: 'soltero' } };
const FIRMANTES = { presidente: { nombre: 'Ana Firmante', cargo: 'Presidenta', dni: '11222333' }, certifican: [{ nombre: 'Beto Uno', dni: '22.333.444' }, { nombre: 'Carla Dos', dni: '33444555' }] };
const datos = () => {
  const p = conDomicilioDelDeudor(datosDeSolicitud(sol, '2026-12-09'));
  Object.assign(p.vehiculo, { dominio: 'ab123cd', marca: 'FORD', modelo: 'KA 1.5 S', tipo: 'SEDAN 5 PUERTAS' });
  return p;
};

test('del crédito salen solo el deudor y el vehículo', () => {
  assert.deepEqual(datosHojas(datos()), { deudor: 'PEREZ JUAN CARLOS', dominio: 'AB123CD', automotor: 'FORD KA 1.5 S', tipo: 'SEDAN 5 PUERTAS' });
});

test('los firmantes: DNI con puntos, lo que falta se avisa', () => {
  const f = firmantesDe(FIRMANTES);
  assert.equal(f.presidente.dni, '11.222.333'); assert.equal(f.certifican[1].dni, '33.444.555');
  assert.deepEqual(faltanFirmantes(FIRMANTES), []);
  assert.deepEqual(faltanFirmantes(undefined), ['quién firma por la Mutual', 'su cargo', 'su DNI', 'primera persona que certifica', 'segunda persona que certifica']);
});

test('el PDF de los contratos suma dos hojas A4 al final, con firmantes o sin ellos', async () => {
  const p = datos();
  const { bytes } = await armarFormularios(p, { hoy: '2026-12-09', cuales: ['a', 'b'] });
  const antes = (await PDFDocument.load(bytes)).getPageCount();
  const con = await agregarHojas(bytes, p, FIRMANTES);
  const doc = await PDFDocument.load(con);
  assert.equal(doc.getPageCount(), antes + 2);
  for (const pg of doc.getPages().slice(-2)) { const { width, height } = pg.getSize(); assert.ok(Math.abs(width - 595.28) < 0.1 && Math.abs(height - 841.89) < 0.1); }
  if (process.env.GUARDAR_PDF) writeFileSync(`${process.env.GUARDAR_PDF}/contratos-con-hojas.pdf`, con);
  p.deudor.nombre = 'APELLIDO MUY LARGO '.repeat(10); p.vehiculo.modelo = 'MODELO LARGUISIMO '.repeat(10);
  assert.equal((await PDFDocument.load(await agregarHojas(bytes, p, null))).getPageCount(), antes + 2);
});

test('Parámetros: las firmas se editan solo si la base ya tiene la columna', () => {
  const base = { plazos: [12, 24], pct_financiable: 45, tasa_mensual: 6, gastos: {} };
  const sin = parametrosEnTexto(base);
  assert.equal(sin.conFirmantes, undefined);
  assert.equal('firmantes' in leerParametros(sin).fila, false); // sin la columna no se manda (si no, la base rechaza el guardado)
  const con = parametrosEnTexto({ ...base, firmantes: FIRMANTES });
  assert.equal(con.f_nombre, 'Ana Firmante'); assert.equal(con.f_c1_dni, '22.333.444');
  con.f_c2_nombre = '  Otra   Persona ';
  assert.deepEqual(leerParametros(con).fila.firmantes, { presidente: { nombre: 'Ana Firmante', cargo: 'Presidenta', dni: '11.222.333' },
    certifican: [{ nombre: 'Beto Uno', dni: '22.333.444' }, { nombre: 'Otra Persona', dni: '33.444.555' }] });
});

test('la revisión de los CONTRATOS avisa si faltan las firmas; la de la PRENDA no', () => {
  const p = datos();
  assert.match(htmlFaltanGen({ id: 'x', tipo: 'contratos', p }), /firmas de las dos hojas comunes/);
  assert.doesNotMatch(htmlFaltanGen({ id: 'x', tipo: 'contratos', p, firmantes: FIRMANTES }), /firmas de las dos hojas comunes/);
  assert.doesNotMatch(htmlFaltanGen({ id: 'x', tipo: 'prenda', p }), /firmas/);
});

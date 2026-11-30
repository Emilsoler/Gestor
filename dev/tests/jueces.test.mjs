// El listado de Jueces de Paz (docs/jueces.js), con datos inventados. No necesita el stack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerArchivo, buscar, conEnlaces, htmlResultados } from '../../docs/jueces.js';

const E = [
  { n: 'VILLA FICTICIA', d: 'Unión', t: 'Sr. Juan PRUEBA\nColabora en Pueblo Inventado', r: false },
  { n: 'PUEBLO INVENTADO', d: 'Colón', t: 'Sra. Ana EJEMPLO', r: false },
  { n: 'PARAJE ver Villa Ficticia', d: '', t: '', r: true },
];

test('lee el archivo y rechaza cualquier otro', () => {
  const x = leerArchivo(JSON.stringify({ formato: 'jueces-paz-1', fuente: 'prueba', entradas: E }));
  assert.equal(x.entradas.length, 3);
  for (const malo of ['hola', '{}', JSON.stringify({ formato: 'jueces-paz-1', fuente: 'x', entradas: [] }), JSON.stringify({ formato: 'jueces-paz-1', fuente: 'x', entradas: [{ n: 1 }] })]) {
    assert.throws(() => leerArchivo(malo), /no es el listado/);
  }
});

test('busca sin tildes y pone primero la localidad', () => {
  assert.deepEqual(buscar(E, 'pueblo inventado').map((e) => e.n), ['PUEBLO INVENTADO', 'VILLA FICTICIA']);
  assert.deepEqual(buscar(E, 'union prueba').map((e) => e.n), ['VILLA FICTICIA']);
  assert.equal(buscar(E, '').length, 3);
});

test('correos y teléfonos se pueden tocar; fechas y códigos no; todo escapado', () => {
  const h = conEnlaces('<b> Tel. 03999-000000 Email: nadie@ejemplo.com.ar. C.P.5000 dec. 7-6-2012');
  assert.match(h, /href="tel:03999000000"/);
  assert.match(h, /href="mailto:nadie@ejemplo\.com\.ar"/);
  assert.equal((h.match(/href=/g) || []).length, 2);
  assert.ok(h.startsWith('&lt;b&gt;'));
  assert.match(htmlResultados(E), /juez-ref/);
});

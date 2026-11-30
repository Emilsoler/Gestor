// «Agencias conectadas» (migración 0051), la parte que no necesita la base: cómo se agrupan los vendedores por agencia,
// cómo se dice cuánto hace que entró y el cartel que ve la Mutual (docs/agencias/master/panel.js). No necesita el stack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumenConectadas, haceTexto, htmlConectadas } from '../../docs/agencias/master/panel.js';

const fila = (agencia_id, agencia, vendedor, hace_seg, conectado) => ({ agencia_id, agencia, vendedor_id: `${agencia_id}-${vendedor}`, vendedor, titular: false, hace_seg, conectado });
const FILAS = [
  fila('a', 'Auto Sur', 'Ana', 20, true),
  fila('a', 'Auto Sur', 'Beto', 9000, false),
  fila('b', 'Norte <b>', 'Cris', 600, false),
  fila('c', 'Nueva', 'Dan', null, false),
  fila('d', 'Centro', 'Eva', 5, true),
];

test('una agencia está conectada si alguno de sus vendedores lo está; las conectadas van primero', () => {
  const r = resumenConectadas(FILAS);
  assert.deepEqual(r.conectadas.map((g) => g.nombre), ['Auto Sur', 'Centro']);
  assert.deepEqual(r.otras.map((g) => g.nombre), ['Norte <b>', 'Nueva'], 'la que estuvo más hace menos arriba; la que nunca entró, al final');
  assert.equal(r.total, 4);
  assert.deepEqual(resumenConectadas(null), { conectadas: [], otras: [], total: 0 });
});

test('cuánto hace que entró', () => {
  assert.equal(haceTexto(20), 'hace 1 min');
  assert.equal(haceTexto(600), 'hace 10 min');
  assert.equal(haceTexto(3 * 3600), 'hace 3 h');
  assert.equal(haceTexto(86400), 'hace 1 día');
  assert.equal(haceTexto(3 * 86400), 'hace 3 días');
  assert.equal(haceTexto(null), 'todavía no entró');
});

test('los logos: todos a la vista, cada uno con su punto, y nada si la base no lo tiene', () => {
  const h = htmlConectadas({ filas: FILAS }, {});
  assert.match(h, /2 agencias conectadas/);
  assert.ok(!h.includes('aria-expanded') && !h.includes('<button'), 'no hay nada para desplegar');
  assert.equal((h.match(/class="ag-conx-item"/g) || []).length, 4);
  assert.equal((h.match(/class="ag-punto verde"/g) || []).length, 2);
  assert.equal((h.match(/class="ag-punto roja"/g) || []).length, 2);
  assert.match(h, /Auto Sur: conectada ahora \(Ana\)/, 'con dos vendedores se dice cuál está conectado');
  assert.ok(!h.includes('Beto'), 'el que no está conectado no se nombra');
  assert.match(h, /hace 10 min/);
  assert.match(h, /todavía no entró/);
  assert.ok(h.includes('Norte &lt;b&gt;') && !h.includes('Norte <b>'), 'los nombres se escapan');
  assert.ok(h.indexOf('Auto Sur') < h.indexOf('Centro') && h.indexOf('Centro') < h.indexOf('Norte'), 'por nombre: no se mueven al conectarse');

  assert.match(htmlConectadas({ filas: [fila('a', 'Auto Sur', 'Ana', 20, true)] }), /1 agencia conectada/);
  assert.match(htmlConectadas({ filas: [fila('b', 'Norte', 'Cris', 600, false)] }), /Ninguna agencia conectada/);
  assert.match(htmlConectadas({ filas: [] }), /Todavía no hay agencias activas/);
  assert.equal(htmlConectadas({ filas: null }), '');
  assert.equal(htmlConectadas(undefined), '');
});

test('en la solapa Agencias cada logo es un botón: están también las pausadas, aun sin saber quién está conectada', () => {
  const agencias = [{ id: 'a', nombre: 'Auto Sur', activa: true }, { id: 'z', nombre: 'Vieja', activa: false }];
  const h = htmlConectadas({ filas: FILAS }, {}, { agencias, elegida: 'a' });
  assert.equal((h.match(/data-a="ag-elegir"/g) || []).length, 2);
  assert.match(h, /data-id="a" aria-pressed="true"/);
  assert.match(h, /Pausada/);
  assert.equal((h.match(/class="ag-punto /g) || []).length, 1, 'la pausada no lleva punto');
  assert.match(h, /1 de 20 activas/);
  const sin = htmlConectadas({ filas: null }, {}, { agencias, elegida: '' });
  assert.equal((sin.match(/data-a="ag-elegir"/g) || []).length, 2);
  assert.ok(!sin.includes('ag-punto'));
});

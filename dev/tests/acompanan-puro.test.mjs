// Los PDF en papel común que acompañan a los contratos, cada uno en su archivo (23/12/2026). Sin stack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { armarAcompanan } from '../../docs/agencias/master/acompanan.js';
import { datosDeSolicitud } from '../../docs/agencias/master/prendaforms.js';

const constancia = new Uint8Array(readFileSync(new URL('../../docs/agencias/master/constancia-arca.pdf', import.meta.url)));
const hojas = (bytes) => { const f = `${tmpdir()}/acompanan-${process.pid}.pdf`; writeFileSync(f, bytes); return execFileSync('pdftotext', ['-layout', f, '-']).toString().split('\f').slice(0, -1); };

test('dos PDF: solicitud, recibo, ARCA y hoja interna; y hoja a continuación con anexo', async () => {
  const p = datosDeSolicitud({ denominacion: 'PEREZ JUAN', cuit: '20111111112', monto: 3000000, cuotas: 12, cuota: 396360, datos: { dni: '11111111', cbu: '0110000000000000000000' } }, '2026-12-23');
  const [a, b, ...mas] = await armarAcompanan(p, null, constancia);
  assert.equal(mas.length, 0);
  assert.deepEqual([a.etiqueta, b.etiqueta], ['Solicitud y recibo', 'Hoja a continuacion y anexo']);
  const x = hojas(a.bytes), y = hojas(b.bytes);
  assert.match(x[0], /SOLICITUD DE AYUDA ECONOMICA/); assert.match(x[1], /RECIBO/); assert.match(x[2], /CONSTANCIA/i);
  assert.match(x.at(-1), /Sellado/); assert.match(x.at(-1), /CBU/);
  assert.ok(!x.join('').includes('HOJA A CONTINUACION'));
  assert.equal(y.length, 2);
  assert.match(y[0], /HOJA A CONTINUACION CONTRATO DE PRENDA/); assert.match(y[1], /SALVAR CORRECCIONES/);
});

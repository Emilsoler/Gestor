// El convenio en Word de un acuerdo (docs/convenio.js), con datos inventados. No necesita el stack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { datosDeLaCausa, valoresConvenio, CAMPOS_CONVENIO, MODELO_CONVENIO } from '../../docs/convenio.js';
import { armarAcuerdo } from '../../docs/cobranzas/acuerdo.js';

export const CAUSA = {
  expte: '999', actor: 'AMB', demandado: 'PRUEBA PEDRO', tipo: 'PRENDARIO', nom: '2', oficina: 'OEP', cautelar: 'Sin Cautelar', liquidacion: null,
  demandados: [{ nombre: 'PRUEBA PEDRO', dni: '20111222', domicilio: 'Calle Falsa 100, Bell Ville' }],
  titulos: [{ tipo: 'prenda', monto: 1500000, vence: '2026-03-10', vehiculo: 'Fiat Cronos dominio AB123CD', descripcion: 'Contrato de prenda del 10/01/2026, inscripto el 15/01/2026 (RPA Bell Ville N° 1). 24 cuotas de $ 100.000. Mora desde la cuota 3.' }],
};
const CUOTAS = [1, 2].map((i) => ({ rubro: 'capital', vence: `2027-0${i}-10`, monto: 800000, estado: 'pendiente' }));
const modelo = () => new Uint8Array(readFileSync(new URL('../../docs/' + MODELO_CONVENIO, import.meta.url)));
const texto = async (blob) => {
  const { inflateRawSync } = await import('node:zlib');
  const b = Buffer.from(await blob.arrayBuffer());
  for (let i = b.indexOf('PK\x01\x02'); i >= 0; i = b.indexOf('PK\x01\x02', i + 4)) {
    const n = b.readUInt16LE(i + 28), nombre = b.toString('utf8', i + 46, i + 46 + n);
    if (nombre !== 'word/document.xml') continue;
    const o = b.readUInt32LE(i + 42), ini = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28), datos = b.subarray(ini, ini + b.readUInt32LE(i + 20));
    return String(b.readUInt16LE(i + 10) ? inflateRawSync(datos) : datos).replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
  }
  throw new Error('sin document.xml');
};

for (const [nombre, g] of [['con garantía', { nombre: 'Ana', apellido: 'Fiadora', dni: '30111222', domicilio: 'Otra 5, Bell Ville' }], ['sin garantía', null]]) {
  test(`convenio ${nombre}: completo y sin campos colgados`, async () => {
    const x = valoresConvenio(CAUSA, CUOTAS, { d: datosDeLaCausa(CAUSA, '2026-12-14'), g }, '2026-12-14');
    assert.equal(x.error, undefined);
    const { blob, faltan } = await armarAcuerdo(modelo(), x.valores, CAMPOS_CONVENIO, {}, x.si);
    assert.deepEqual(faltan, []);
    const t = await texto(blob);
    assert.doesNotMatch(t, /\{\{|\}\}|\[\[|\[[a-záéíóúN]/);
    assert.match(t, /PRUEBA PEDRO/);
    assert.equal(/FIANZA/.test(t), !!g);
    if (g) { assert.match(t, /Ana Fiadora|FIADORA ANA|ANA FIADORA/i); assert.match(t, /Otra 5, Bell Ville/); }
  });
}

test('el punto del capital dice lo que suman las cuotas', () => {
  const frase = (d) => valoresConvenio(CAUSA, CUOTAS, { d: { ...datosDeLaCausa(CAUSA, '2026-12-14'), ...d }, g: null }, '2026-12-14').valores.capital_frase;
  assert.match(frase({}), /suma total de PESOS .*\$1\.600\.000/);
  assert.match(frase({ interes: '100.000' }), /\$1\.500\.000\) con más .*\$100\.000/);
  assert.doesNotMatch(frase({ interes: '50.000' }), /con más/);
});

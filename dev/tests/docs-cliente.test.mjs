// «Link para el cliente» (migración 0062): la función `docs-cliente` de punta a punta en el stack local.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sql, limpiar, entrar, env, servicio } from './helpers.mjs';

const BASE = `${env.SUPABASE_URL}/functions/v1/docs-cliente`;
const CUIT = '20301234563';
const CLAVE = CUIT.slice(2, 10).slice(-3);
async function pedir(jwt, cuerpo) {
  const form = cuerpo instanceof FormData;
  const r = await fetch(BASE, { method: 'POST', headers: { apikey: env.ANON_KEY, ...(form ? {} : { 'content-type': 'application/json' }), ...(jwt ? { authorization: `Bearer ${jwt}` } : {}) }, body: form ? cuerpo : JSON.stringify(cuerpo) });
  return { status: r.status, d: await r.json() };
}
function archivo(t, { d = CLAVE, item = 'dni', acepta = 'si', bytes = [0xff, 0xd8, 0xff, 1, 2, 3] } = {}) {
  const f = new FormData();
  f.append('t', t); f.append('d', d); f.append('item', item); f.append('consentimiento', acepta); f.append('archivo', new File([new Uint8Array(bytes)], 'juan.jpg'));
  return f;
}
async function cuenta(email, nombre) {
  const { error } = await servicio().auth.admin.createUser({ email, password: 'Agencia-123456', email_confirm: true });
  if (error) throw new Error(error.message);
  sql(`select gestor.autorizar_agencia('${email}', '${nombre}', gestor.hoy())`);
  return (await entrar(email, 'Agencia-123456')).sesion.access_token;
}
let prueba, otra, consulta, consultaOtra;
before(async () => {
  limpiar();
  sql('delete from public.pedidos_documentos; delete from public.solicitudes_credito; delete from public.agencias;');
  prueba = await cuenta('prueba@test.local', 'Prueba');
  otra = await cuenta('otra@test.local', 'Otra');
  sql(`update public.agencias set link_cliente = true where email = 'prueba@test.local'; update public.agencias set clave_temporal = false; update public.agencia_vendedores set clave_temporal = false;`);
  const nueva = (n) => sql(`insert into public.consultas_bcra (cuit, denominacion, semaforo, resultado) values ('${CUIT}', 'CLIENTE', 'verde', '{}') returning id`).trim().split('\n')[0];
  consulta = nueva(); consultaOtra = nueva();
  sql(`alter table public.consultas_bcra disable trigger user; update public.consultas_bcra set consultado_por = 'Agencia · Prueba' where id = '${consulta}'; update public.consultas_bcra set consultado_por = 'Agencia · Otra' where id = '${consultaOtra}'; alter table public.consultas_bcra enable trigger user;`);
});

test('solo la cuenta habilitada, con su propia consulta', async () => {
  assert.deepEqual((await pedir(otra, { accion: 'estado', consulta: consultaOtra })).d, { habilitado: false });
  assert.equal((await pedir(otra, { accion: 'generar', consulta: consultaOtra, items: ['dni'] })).status, 400);
  assert.equal((await pedir(prueba, { accion: 'generar', consulta: consultaOtra, items: ['dni'] })).d.error, 'consulta');
  assert.equal((await pedir(null, { accion: 'generar', consulta, items: ['dni'] })).status, 401);
  assert.equal((await pedir(env.ANON_KEY, { accion: 'estado', consulta })).status, 401);
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/pedidos_documentos?select=*`, { headers: { apikey: env.ANON_KEY, authorization: `Bearer ${prueba}` } });
  assert.ok(!r.ok, 'la tabla no se lee por la API');
});

test('el cliente sube, envía, y se suma a la solicitud', async () => {
  const g = await pedir(prueba, { accion: 'generar', consulta, items: ['dni', 'servicio', 'inventado'] });
  assert.equal(g.status, 200, JSON.stringify(g.d));
  assert.deepEqual(g.d.pedido.items, ['dni', 'servicio']);
  const t = g.d.t;
  assert.ok(!sql('select token_hash from public.pedidos_documentos').includes(t), 'no se guarda el código');
  assert.equal((await pedir(null, { accion: 'abrir', t, d: '000' })).d.error, 'clave');
  const a = await pedir(null, { accion: 'abrir', t, d: CLAVE });
  assert.equal(a.status, 200, JSON.stringify(a.d));
  assert.ok(!JSON.stringify(a.d).includes(CUIT) && !JSON.stringify(a.d).includes('CLIENTE'));
  assert.equal((await pedir(null, { accion: 'terminar', t, d: CLAVE })).d.error, 'vacio');
  assert.equal((await pedir(null, archivo(t, { acepta: '' }))).d.error, 'consentimiento');
  assert.equal((await pedir(null, archivo(t, { item: 'titulo' }))).d.error, 'pedido');
  assert.equal((await pedir(null, archivo(t, { bytes: [1, 2, 3, 4, 5, 6] }))).d.error, 'tipo');
  assert.equal((await pedir(null, archivo(t, { d: '000' }))).d.error, 'clave');
  assert.equal((await pedir(null, archivo(t))).status, 200);
  assert.equal((await pedir(null, { accion: 'terminar', t, d: CLAVE })).status, 200);
  assert.equal((await pedir(null, archivo(t))).d.error, 'enviado');
  const e = await pedir(prueba, { accion: 'estado', consulta });
  assert.equal(e.d.pedido.estado, 'enviado');
  assert.ok(!/path|url|cliente\//.test(JSON.stringify(e.d)));
  const [ag, vend] = sql(`select agencia_id, id from public.agencia_vendedores where email = 'prueba@test.local'`).trim().split('\n')[0].split('|').map((x) => x.trim());
  const sol = sql(`insert into public.solicitudes_credito (agencia_id, vendedor_id, agencia, cuit, denominacion, consulta, semaforo, cliente, vehiculo, anio, monto, cuotas, cuota, total, tasa, cft, estado)
    values ('${ag}', '${vend}', 'Prueba', '${CUIT}', 'CLIENTE', '${consulta}', 'verde', '', 'Auto', '2020', 1, 1, 1, 1, 1, 1, 'cargando') returning id`).trim().split('\n')[0];
  assert.equal((await pedir(prueba, { accion: 'adjuntar', solicitud: sol })).d.sumados, 1);
  assert.match(sql(`select archivos->0->>'nombre' from public.solicitudes_credito where id = '${sol}'`), /^Cliente - DNI/);
  assert.equal((await pedir(prueba, { accion: 'adjuntar', solicitud: sol })).d.sumados, 0);
  assert.equal((await pedir(null, { accion: 'abrir', t, d: CLAVE })).d.error, 'enlace');
});

test('si el cliente termina después de enviada la solicitud, se suma igual', async () => {
  const t = (await pedir(prueba, { accion: 'generar', consulta, items: ['dni'] })).d.t;
  sql(`alter table public.solicitudes_credito disable trigger user; update public.solicitudes_credito set estado = 'pendiente', archivos = '[]', momento = now(); alter table public.solicitudes_credito enable trigger user`);
  assert.equal((await pedir(null, archivo(t))).status, 200);
  assert.equal((await pedir(null, { accion: 'terminar', t, d: CLAVE })).status, 200);
  assert.equal(sql('select jsonb_array_length(archivos) from public.solicitudes_credito'), '1');
});

test('renovar, anular, vencer y trabar', async () => {
  const gen = async () => (await pedir(prueba, { accion: 'generar', consulta, items: ['dni'] })).d.t;
  const t1 = await gen(), t2 = await gen();
  assert.equal((await pedir(null, { accion: 'abrir', t: t1, d: CLAVE })).d.error, 'enlace');
  await pedir(prueba, { accion: 'anular', consulta });
  assert.equal((await pedir(null, { accion: 'abrir', t: t2, d: CLAVE })).d.error, 'enlace');
  const t3 = await gen();
  sql(`update public.pedidos_documentos set vence = now() - interval '1 minute' where estado = 'abierto'`);
  assert.equal((await pedir(null, { accion: 'abrir', t: t3, d: CLAVE })).d.error, 'enlace');
  const t4 = await gen();
  const rs = await Promise.all(Array.from({ length: 12 }, () => pedir(null, { accion: 'abrir', t: t4, d: '000' })));
  assert.ok(rs.filter((r) => r.d.error === 'clave').length <= 4);
  assert.equal((await pedir(null, { accion: 'abrir', t: t4, d: CLAVE })).d.error, 'trabado');
  sql(`update public.agencias set link_cliente = false`);
  assert.equal((await pedir(null, { accion: 'abrir', t: t4, d: CLAVE })).d.error, 'enlace');
});

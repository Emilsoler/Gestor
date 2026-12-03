// Avisos al celular de la agencia (migración 0063): cuando la Mutual pasa una solicitud a revisión, la aprueba o la
// rechaza, al vendedor que la mandó le llega una notificación cifrada (Web Push).
//
// Lo que se controla: que cada vendedor registre solo su celular, que el aviso le llegue solo al que mandó la solicitud
// (no a otro vendedor de la misma agencia, ni a otra agencia, ni a la Mutual), que diga el estado que tiene la base y no
// lleve el CUIT ni la nota (sí el nombre del cliente), que no se repita, que solo la Mutual lo pueda pedir y que las tablas estén
// cerradas a la API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { sql, limpiar, crearCuenta, entrar, env, servicio, anon } from './helpers.mjs';
import { celular, descifrar } from './push-lector.mjs';
import { deB64u } from '../../supabase/functions/agencias/push.js';

const FN = `${env.SUPABASE_URL}/functions/v1/agencias`;
async function pedir(jwt, cuerpo) {
  const r = await fetch(FN, {
    method: 'POST',
    headers: { apikey: env.ANON_KEY, 'content-type': 'application/json', origin: 'http://127.0.0.1:8080', authorization: `Bearer ${jwt}` },
    body: JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  return { status: r.status, datos: JSON.parse(texto), texto };
}

// El servidor de avisos de mentira: cada celular tiene su dirección.
let avisos = [];
const servidor = http.createServer((req, res) => {
  const partes = [];
  req.on('data', (c) => partes.push(c));
  req.on('end', () => { avisos.push({ url: req.url, headers: req.headers, cuerpo: Buffer.concat(partes) }); res.writeHead(req.url.includes('vencido') ? 410 : 201).end(); });
});

let emi, titular, dos, otra, telTitular, telDos, telOtra, telEmi, solTitular, solDos;
const suscripcion = (t) => ({ endpoint: t.sub.endpoint, keys: { p256dh: t.sub.p256dh, auth: t.sub.auth } });
const leer = async (t, a) => JSON.parse(await descifrar(new Uint8Array(a.cuerpo), t.par, t.auth));
const de = (t) => avisos.filter((a) => a.url === new URL(t.sub.endpoint).pathname);

before(async () => {
  limpiar();
  sql(`delete from public.avisos_push; delete from public.avisos_push_agencia; delete from public.push_claves; delete from public.solicitudes_credito; delete from public.agencias;
       update public.ajustes_agencias set habilitado = true;`);
  await new Promise((ok) => servidor.listen(54347, '127.0.0.1', ok));
  await crearCuenta('emi@test.local', 'Clave-de-prueba-2026', 'Emi');
  emi = (await entrar('emi@test.local', 'Clave-de-prueba-2026')).sesion.access_token;
  for (const [email, nombre] of [['salon@test.local', 'Salón Uno'], ['otra@test.local', 'Otra Agencia']]) {
    const { error } = await servicio().auth.admin.createUser({ email, password: 'Agencia-123456', email_confirm: true });
    assert.ifError(error);
    sql(`select gestor.autorizar_agencia('${email}', '${nombre}', null)`);
  }
  const { error } = await servicio().auth.admin.createUser({ email: 'dos@salon.test', password: 'Agencia-123456', email_confirm: true });
  assert.ifError(error);
  sql(`select gestor.autorizar_vendedor('salon@test.local', 'dos@salon.test', 'Vendedora Dos')`);
  titular = (await entrar('salon@test.local', 'Agencia-123456')).sesion.access_token;
  dos = (await entrar('dos@salon.test', 'Agencia-123456')).sesion.access_token;
  otra = (await entrar('otra@test.local', 'Agencia-123456')).sesion.access_token;
  for (const j of [titular, dos, otra]) await pedir(j, { accion: 'clave_definida' });
  [telTitular, telDos, telOtra, telEmi] = await Promise.all([celular(), celular(), celular(), celular()]);
  telTitular.sub.endpoint = 'http://127.0.0.1:54347/push/titular';
  telDos.sub.endpoint = 'http://127.0.0.1:54347/push/dos';
  telOtra.sub.endpoint = 'http://127.0.0.1:54347/push/otra';
  telEmi.sub.endpoint = 'http://127.0.0.1:54347/push/emi';
  const ag = sql(`select id from public.agencias where email = 'salon@test.local'`);
  const vt = sql(`select id from public.agencia_vendedores where email = 'salon@test.local'`);
  const vd = sql(`select id from public.agencia_vendedores where email = 'dos@salon.test'`);
  [solTitular, solDos] = sql(`insert into public.solicitudes_credito (agencia_id, vendedor_id, agencia, cuit, denominacion, semaforo, vehiculo, anio, monto, cuotas, cuota, total, tasa, cft, estado)
       select '${ag}', v.id, 'Salón Uno', '20111111112', v.n, 'verde', 'Fiat Cronos 1.3', 2021, 3500000, 24, 300000, 7200000, 5, 90, 'pendiente'
         from (values ('${vt}'::uuid, 'PEREZ JUAN', 1), ('${vd}'::uuid, 'GOMEZ ANA', 2)) v(id, n, o) order by o returning id`).split('\n');
});
after(() => servidor.close());

test('cada vendedor registra su celular; la clave es la misma de los avisos de la Mutual', async () => {
  const clave = await pedir(titular, { accion: 'aviso_clave' });
  assert.equal(clave.status, 200);
  assert.equal(deB64u(clave.datos.publica).length, 65);
  assert.equal((await pedir(emi, { accion: 'push_clave' })).datos.publica, clave.datos.publica);
  const mal = await pedir(titular, { accion: 'aviso_suscribir', suscripcion: { endpoint: 'http://ejemplo.com/x', keys: { p256dh: telTitular.sub.p256dh, auth: telTitular.sub.auth } } });
  assert.equal(mal.status, 400, 'solo https (o el 127.0.0.1 de las pruebas)');
  assert.equal((await pedir(titular, { accion: 'aviso_suscribir', suscripcion: { endpoint: telTitular.sub.endpoint } })).status, 400, 'sin claves no');
  for (const [j, t] of [[titular, telTitular], [dos, telDos], [otra, telOtra]]) {
    assert.equal((await pedir(j, { accion: 'aviso_suscribir', suscripcion: suscripcion(t), agente: 'iPhone de prueba' })).status, 200);
  }
  await pedir(emi, { accion: 'push_suscribir', suscripcion: suscripcion(telEmi) });
  assert.equal(sql('select count(*) from public.avisos_push_agencia'), '3');
  assert.equal(sql('select count(*) from public.avisos_push'), '1', 'los celulares de la Mutual quedan aparte');
  // La Mutual no usa los avisos de las agencias, ni una agencia los de la Mutual.
  for (const accion of ['aviso_clave', 'aviso_suscribir', 'aviso_probar', 'aviso_quitar']) assert.equal((await pedir(emi, { accion, suscripcion: suscripcion(telEmi) })).status, 400, `la Mutual no ${accion}`);
  assert.equal((await pedir(titular, { accion: 'push_suscribir', suscripcion: suscripcion(telTitular) })).status, 400);
});

test('el aviso de prueba le llega solo al celular de ese vendedor', async () => {
  avisos = [];
  const r = await pedir(dos, { accion: 'aviso_probar' });
  assert.equal(r.status, 200);
  assert.deepEqual([r.datos.enviados, r.datos.celulares], [1, 1]);
  assert.equal(avisos.length, 1);
  assert.equal((await leer(telDos, avisos[0])).t, 'Aviso de prueba');
});

test('aprobar, rechazar o pasar a revisión le avisa solo al vendedor que mandó la solicitud', async () => {
  avisos = [];
  sql(`update public.solicitudes_credito set estado = 'en_analisis' where id = '${solDos}'`);
  let r = await pedir(emi, { accion: 'avisar_estado', id: solDos });
  assert.equal(r.status, 200);
  assert.equal(r.datos.avisado, true);
  assert.equal(r.datos.enviados, 1);
  assert.equal(avisos.length, 1, 'ni a la titular de la misma agencia, ni a otra agencia, ni a la Mutual');
  let d = await leer(telDos, de(telDos)[0]);
  assert.equal(d.t, 'Solicitud en revisión');
  assert.match(d.c, /^GOMEZ ANA · Fiat Cronos 1\.3 2021 · \$ 3\.500\.000 en 24 cuotas/, 'con el nombre del cliente');
  assert.equal(d.u, '/Gestor/agencias/#solicitudes');
  assert.ok(!/20111111112|20-11111111-2/.test(JSON.stringify(d)), 'sin el CUIT del cliente (se ve con el celular bloqueado)');

  // Pedirlo de nuevo con el mismo estado no repite el aviso.
  avisos = [];
  r = await pedir(emi, { accion: 'avisar_estado', id: solDos });
  assert.deepEqual([r.datos.avisado, r.datos.repetido], [false, true]);
  assert.equal(avisos.length, 0);

  // Aprobada, con nota: la nota no viaja en el aviso.
  sql(`update public.solicitudes_credito set estado = 'aprobada', nota = 'Traer el libre deuda del Banco X' where id = '${solDos}'`);
  r = await pedir(emi, { accion: 'avisar_estado', id: solDos });
  assert.equal(r.datos.enviados, 1);
  d = await leer(telDos, de(telDos)[0]);
  assert.equal(d.t, 'Solicitud aprobada');
  assert.match(d.c, /te dejó una respuesta/);
  assert.ok(!/libre deuda/i.test(d.c));

  // Rechazada la de la titular: le llega a ella.
  avisos = [];
  sql(`update public.solicitudes_credito set estado = 'rechazada' where id = '${solTitular}'`);
  r = await pedir(emi, { accion: 'avisar_estado', id: solTitular });
  assert.equal(r.datos.enviados, 1);
  assert.equal(avisos.length, 1);
  assert.equal((await leer(telTitular, de(telTitular)[0])).t, 'Solicitud rechazada');
});

test('una cuenta «solo panel máster» también lo puede pedir', async () => {
  const { error } = await servicio().auth.admin.createUser({ email: 'maca@test.local', password: 'Clave-de-prueba-2026', email_confirm: true });
  assert.ifError(error);
  sql(`select gestor.autorizar_master('maca@test.local', 'Maca Prueba', false)`);
  const maca = (await entrar('maca@test.local', 'Clave-de-prueba-2026')).sesion.access_token;
  avisos = [];
  sql(`update public.solicitudes_credito set estado = 'en_analisis' where id = '${solTitular}'`);
  const r = await pedir(maca, { accion: 'avisar_estado', id: solTitular });
  assert.equal(r.status, 200);
  assert.equal(r.datos.enviados, 1);
  assert.equal((await leer(telTitular, de(telTitular)[0])).t, 'Solicitud en revisión');
});

test('«Recibida» no se avisa, y solo la Mutual puede pedir un aviso', async () => {
  avisos = [];
  sql(`update public.solicitudes_credito set estado = 'pendiente' where id = '${solTitular}'`);
  assert.equal((await pedir(emi, { accion: 'avisar_estado', id: solTitular })).datos.avisado, false);
  sql(`update public.solicitudes_credito set estado = 'aprobada' where id = '${solTitular}'`);
  for (const j of [titular, dos, otra]) assert.equal((await pedir(j, { accion: 'avisar_estado', id: solTitular })).status, 400, 'una agencia no manda avisos');
  assert.equal((await pedir(emi, { accion: 'avisar_estado', id: 'no-es-un-id' })).status, 400);
  assert.equal((await pedir(emi, { accion: 'avisar_estado', id: '00000000-0000-0000-0000-000000000001' })).status, 404);
  assert.equal(avisos.length, 0);
});

test('un celular es de la cuenta que lo registró último, y al quitarlo deja de recibir', async () => {
  // El celular de la titular pasa a la otra agencia (por ejemplo, otra persona entra en ese teléfono).
  await pedir(otra, { accion: 'aviso_suscribir', suscripcion: suscripcion(telTitular) });
  assert.equal(sql(`select count(*) from public.avisos_push_agencia a join public.agencia_vendedores v on v.id = a.vendedor_id where v.email = 'salon@test.local'`), '0');
  // La otra agencia no puede quitar un celular que no es suyo.
  await pedir(titular, { accion: 'aviso_quitar', suscripcion: { endpoint: telOtra.sub.endpoint } });
  assert.equal(sql(`select count(*) from public.avisos_push_agencia where endpoint = '${telOtra.sub.endpoint}'`), '1');
  assert.equal((await pedir(otra, { accion: 'aviso_quitar', suscripcion: { endpoint: telOtra.sub.endpoint } })).status, 200);
  assert.equal(sql(`select count(*) from public.avisos_push_agencia where endpoint = '${telOtra.sub.endpoint}'`), '0');
});

test('un celular que ya no recibe avisos se borra solo', async () => {
  const vencido = await celular();
  vencido.sub.endpoint = 'http://127.0.0.1:54347/push/vencido';
  await pedir(dos, { accion: 'aviso_suscribir', suscripcion: suscripcion(vencido) });
  const r = await pedir(dos, { accion: 'aviso_probar' });
  assert.equal(r.datos.fallidos, 1);
  assert.equal(sql(`select count(*) from public.avisos_push_agencia where endpoint = '${vencido.sub.endpoint}'`), '0');
});

test('las tablas de los avisos no se leen ni se escriben por la API', async () => {
  const yo = await entrar('emi@test.local', 'Clave-de-prueba-2026');
  const agencia = await entrar('salon@test.local', 'Agencia-123456');
  for (const c of [anon(), yo, agencia]) {
    for (const t of ['avisos_push_agencia', 'avisos_solicitud']) {
      const { data, error } = await c.from(t).select('*');
      assert.ok(error || !data?.length, `${t} no se lee`);
      const ins = await c.from(t).insert(t === 'avisos_solicitud' ? { solicitud_id: solDos, estado: 'aprobada' } : { vendedor_id: '00000000-0000-0000-0000-000000000001', endpoint: 'https://x.example/aaaaaaaaaaaaaaaaaaaa', p256dh: 'a'.repeat(40), auth: 'b'.repeat(20) });
      assert.ok(ins.error, `${t} no se escribe`);
    }
  }
  // Borrar la solicitud borra su registro de avisos.
  sql(`delete from public.solicitudes_credito where id = '${solDos}'`);
  assert.equal(sql(`select count(*) from public.avisos_solicitud where solicitud_id = '${solDos}'`), '0');
});

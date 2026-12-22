// Bandeja de entrada de solicitudes y documentos agregados después de enviar (migración 0069, pedido del 22/12/2026).
// Requiere `dev/stack.sh up` y `node dev/serve.mjs`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { sql, limpiar, crearCuenta, entrar, env, servicio } from './helpers.mjs';
import { celular, descifrar } from './push-lector.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const FN = `${env.SUPABASE_URL}/functions/v1/agencias`;
const CLAVE = 'Clave-bandeja-2026';
const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const cab = (jwt) => ({ apikey: env.ANON_KEY, origin: 'http://127.0.0.1:8080', authorization: `Bearer ${jwt}` });
const PDF = new TextEncoder().encode('%PDF-1.4\n%prueba\n');
async function leerR(r) { const t = await r.text(); return { status: r.status, datos: t ? JSON.parse(t) : null, texto: t }; }
const pedir = async (jwt, cuerpo) => leerR(await fetch(FN, { method: 'POST', headers: { ...cab(jwt), 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }));
async function agregar(jwt, id, nombre = 'libre deuda.pdf', bytes = PDF, extra = {}) {
  const f = new FormData();
  f.append('accion', 'agregar'); f.append('id', id); f.append('archivo', new Blob([bytes]), nombre);
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return leerR(await fetch(FN, { method: 'POST', headers: cab(jwt), body: f }));
}
const rpc = async (jwt, fn, cuerpo = {}) => leerR(await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...cab(jwt), 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }));
const bandeja = async (jwt) => (await rpc(jwt, 'panel_bandeja')).datos;

let avisos = [], emi, coty, salon, otra, tel, browser;
const servidor = http.createServer((req, res) => { const p = []; req.on('data', (c) => p.push(c)); req.on('end', () => { avisos.push(Buffer.concat(p)); res.writeHead(201).end(); }); });
const nueva = (estado = 'pendiente', nombre = 'PEREZ JUAN', dias = 0) => {
  const id = sql(`insert into public.solicitudes_credito (agencia_id, vendedor_id, agencia, cuit, denominacion, semaforo, vehiculo, anio, monto, cuotas, cuota, total, tasa, cft, estado, momento)
    select v.agencia_id, v.id, 'Salón Uno', '20111111112', '${nombre}', 'verde', 'Fiat Cronos 1.3', 2021, 3500000, 24, 300000, 7200000, 5, 90, 'cargando', now() - interval '${dias} days'
      from public.agencia_vendedores v where v.email = 'salon@test.local' returning id`);
  sql(`begin; select set_config('gestor.solicitud_envio', 'si', true);
       update public.solicitudes_credito set estado = 'pendiente', enviada = now() - interval '${dias} days' where id = '${id}';
       ${estado === 'pendiente' ? '' : `update public.solicitudes_credito set estado = '${estado}' where id = '${id}';`} commit;`);
  return id;
};

before(async () => {
  limpiar();
  sql(`delete from public.avisos_push; delete from public.solicitudes_credito; delete from public.agencias; delete from gestor.masters; update public.ajustes_agencias set habilitado = true;`);
  await new Promise((ok) => servidor.listen(54347, '127.0.0.1', ok));
  await crearCuenta('emi@test.local', CLAVE, 'Emi');
  for (const email of ['salon@test.local', 'otra@test.local', 'coty@test.local']) {
    const { error } = await servicio().auth.admin.createUser({ email, password: CLAVE, email_confirm: true });
    if (error && !/already/i.test(error.message)) throw error;
  }
  sql(`select gestor.autorizar_agencia('salon@test.local', 'Salón Uno', null); select gestor.autorizar_agencia('otra@test.local', 'Otra Agencia', null);
       select gestor.autorizar_master('coty@test.local', 'Coty', false); update public.agencia_vendedores set clave_temporal = false;`);
  [emi, coty, salon, otra] = await Promise.all(['emi', 'coty', 'salon', 'otra'].map(async (x) => (await entrar(`${x}@test.local`, CLAVE)).sesion.access_token));
  tel = await celular(); tel.sub.endpoint = 'http://127.0.0.1:54347/push/emi';
  await pedir(emi, { accion: 'push_suscribir', suscripcion: { endpoint: tel.sub.endpoint, keys: { p256dh: tel.sub.p256dh, auth: tel.sub.auth } } });
  const exe = process.env.CHROME || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
  browser = await chromium.launch(exe ? { executablePath: exe } : {});
});
after(async () => { servidor.close(); await browser?.close(); });

test('leído por persona: que la abra una no se la marca leída a la otra, y un documento nuevo la vuelve a traer', async () => {
  const id = nueva();
  assert.deepEqual((await bandeja(emi)).sin_leer, [id]);
  assert.deepEqual((await bandeja(coty)).sin_leer, [id], 'la cuenta máster también tiene bandeja');
  const n1 = sql(`select to_json(novedad)#>>'{}' from public.solicitudes_credito where id = '${id}'`);
  assert.ok((await rpc(emi, 'panel_solicitud_leida', { p_id: id, p_leida: true, p_hasta: n1 })).status < 300);
  assert.deepEqual((await bandeja(emi)).sin_leer, []);
  assert.equal((await bandeja(emi)).entrada, 1, 'recibida: sigue en Entrada aunque esté leída');
  assert.deepEqual((await bandeja(coty)).sin_leer, [id]);
  sql(`update public.solicitudes_credito set estado = 'aprobada' where id = '${id}'`);
  assert.equal((await bandeja(emi)).entrada, 0, 'cambiarle el estado no es una novedad de la agencia');
  assert.equal((await agregar(salon, id)).status, 200);
  assert.deepEqual((await bandeja(emi)).sin_leer, [id]);
  // Leída hasta una novedad vieja: lo que llegó en el medio no se pierde.
  await rpc(emi, 'panel_solicitud_leida', { p_id: id, p_leida: true, p_hasta: n1 });
  assert.deepEqual((await bandeja(emi)).sin_leer, [id]);
  await rpc(emi, 'panel_solicitud_leida', { p_id: id, p_leida: true });
  assert.deepEqual((await bandeja(emi)).sin_leer, []);
  await rpc(emi, 'panel_solicitud_leida', { p_id: id, p_leida: false });
  assert.deepEqual((await bandeja(emi)).sin_leer, [id]);
});

test('agregar documentos: solo a las propias, no a una rechazada, solo PDF o JPG, hasta 40 y sin tocar lo anterior', async () => {
  const id = nueva('en_analisis');
  assert.equal((await agregar(salon, id, 'uno.pdf', PDF, { slot: 'dni' })).status, 200);
  assert.equal((await agregar(salon, id, 'dos.pdf')).status, 200);
  assert.equal(sql(`select string_agg(e->>'nombre' || ':' || (e->>'slot'), ',') from public.solicitudes_credito, jsonb_array_elements(archivos) e where id = '${id}'`), 'uno.pdf:documentacion,dos.pdf:documentacion');
  assert.equal(sql(`select estado from public.solicitudes_credito where id = '${id}'`), 'en_analisis');
  assert.equal((await agregar(otra, id)).datos.error, 'solicitud', 'otra agencia no puede');
  assert.equal((await agregar(emi, id)).status, 400, 'la Mutual no agrega por acá');
  assert.equal((await agregar(salon, id, 'x.pdf', new TextEncoder().encode('MZ no es un pdf'))).status, 415);
  assert.equal((await agregar(salon, nueva('rechazada'))).datos.error, 'cerrada');
  const det = await pedir(salon, { accion: 'solicitud', id });
  assert.ok(det.datos.solicitud.archivos.every((a) => a.agregado));
  assert.ok(!/path|sha256/.test(det.texto));
  sql(`update public.solicitudes_credito set archivos = (select jsonb_agg('{"slot":"documentacion"}'::jsonb) from generate_series(1, 40)) where id = '${id}'`);
  assert.equal((await agregar(salon, id)).datos.error, 'cantidad');
  sql(`update public.agencias set solo_cotiza = true where email = 'salon@test.local'`);
  assert.equal((await agregar(salon, id)).status, 403);
  sql(`update public.agencias set solo_cotiza = false where email = 'salon@test.local'`);
});

test('un solo aviso al celular por tanda, sin el nombre del cliente', async () => {
  const id = nueva(); avisos = [];
  await agregar(salon, id, 'a.pdf'); await agregar(salon, id, 'b.pdf');
  assert.equal(avisos.length, 0);
  assert.equal((await pedir(otra, { accion: 'agregar_listo', id })).datos.avisados, 0);
  assert.equal((await pedir(salon, { accion: 'agregar_listo', id })).datos.avisados, 2);
  assert.equal((await pedir(salon, { accion: 'agregar_listo', id })).datos.avisados, 0);
  assert.equal(avisos.length, 1);
  const a = JSON.parse(await descifrar(new Uint8Array(avisos[0]), tel.par, tel.auth));
  assert.equal(a.t, 'Salón Uno agregó 2 documentos');
  assert.match(a.c, /Fiat Cronos 1\.3 2021 · \$ 3\.500\.000 en 24 cuotas/);
  assert.ok(!/PEREZ|20111111112/.test(JSON.stringify(a)));
  assert.match(a.u, /#agencias$/);
});

test('permisos: una agencia no llega a la bandeja y las funciones de la clave de servicio están cerradas', async () => {
  const id = nueva();
  for (const [fn, c] of [['panel_bandeja', {}], ['panel_solicitud_leida', { p_id: id, p_leida: true }]]) assert.ok((await rpc(salon, fn, c)).status >= 400, fn);
  for (const j of [emi, coty, salon]) {
    assert.ok((await rpc(j, 'agencia_agregar', { p_user: id, p_id: id, p_archivo: {} })).status >= 400);
    assert.ok((await rpc(j, 'agencia_agregados_avisar', { p_user: id, p_id: id })).status >= 400);
    assert.ok((await fetch(`${env.SUPABASE_URL}/rest/v1/solicitudes_leidas?select=*`, { headers: cab(j) })).status >= 400, 'la tabla no se lee por la API');
  }
});

for (const [nombre, viewport] of [['celular', { width: 390, height: 800 }], ['pc', { width: 1280, height: 900 }]]) {
  test(`de punta a punta: la agencia agrega y la Mutual lo ve en la bandeja (${nombre})`, async () => {
    sql('delete from public.solicitudes_credito');
    const vieja = nueva('en_analisis', 'GOMEZ ANA', 4), id = nueva('aprobada', 'PEREZ JUAN', 1); nueva('pendiente', 'DIAZ LUIS');
    const errores = [];
    const abrir = async (ruta) => {
      const c = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Cordoba', viewport });
      const p = await c.newPage(); p.on('pageerror', (e) => errores.push(e.message)); await p.goto(BASE + ruta); return p;
    };
    const sinDesborde = async (p) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sin desborde lateral');

    const m = await abrir('agencias/master/');
    await m.fill('#i_email', 'emi@test.local'); await m.fill('#i_clave', CLAVE); await m.click('#fIngreso button[type=submit]');
    await m.click('[data-tab="solicitudes"]');
    await m.waitForSelector('.bj-fila');
    assert.equal(await m.locator('.bj-fila.nueva').count(), 3);
    assert.match(norm(await m.innerText('.bj-fila >> nth=0')), /DIAZ LUIS/);
    assert.match(norm(await m.innerText(`.bj-fila[data-id="${vieja}"]`)), /Hace 4 días sin resolver/i);
    await m.click(`.bj-fila[data-id="${id}"]`);
    await m.waitForSelector(`#sol-${id}`);
    assert.equal(await m.locator('.ag-sol').count(), 1, 'se ve solo la que se abrió');
    await m.click('#solVolver');
    await m.waitForSelector('.bj-lista');
    assert.equal(await m.locator(`.bj-fila[data-id="${id}"]`).count(), 0, 'aprobada y leída: sale de Entrada');
    await m.click('[data-carpeta="aprobadas"]');
    await m.waitForSelector(`.bj-fila[data-id="${id}"]:not(.nueva)`);

    const a = await abrir('agencias/');
    await a.fill('input[name=email]', 'salon@test.local'); await a.fill('input[name=clave]', CLAVE); await a.click('#fIngreso button[type=submit]');
    await a.click('[data-vista="solicitudes"]');
    await a.click(`[data-versol="${id}"]`);
    await a.setInputFiles('#agregarDocs input[multiple]', [{ name: 'libre deuda.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) }, { name: 'recibo.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) }, { name: 'de mas.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) }]);
    await a.click('[data-quitaragregado="2"]');
    // Se corta en el segundo: el primero no se manda dos veces.
    let n = 0;
    await a.route('**/functions/v1/agencias', (r) => (/name="accion"\r\n\r\nagregar\r\n/.test(r.request().postDataBuffer()?.toString('latin1') || '') && ++n === 2 ? r.abort() : r.continue()));
    await a.screenshot({ path: `/tmp/bandeja-agencia-${nombre}.png`, fullPage: true });
    await a.click('#btnAgregar');
    await a.waitForSelector('#agregarDocs [role=alert]');
    assert.equal(await a.locator('[data-quitaragregado]').count(), 1);
    await a.click('#btnAgregar');
    await a.waitForFunction(() => !document.querySelector('[data-quitaragregado]') && /enviado a la Mutual/.test(document.querySelector('#agregarDocs')?.textContent || ''));
    assert.equal(sql(`select string_agg(e->>'nombre', ',') from public.solicitudes_credito, jsonb_array_elements(archivos) e where id = '${id}'`), 'libre deuda.pdf,recibo.pdf');
    await sinDesborde(a);

    await m.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // la revisión de cada minuto
    await m.waitForSelector(`.bj-fila.nueva[data-id="${id}"]`);
    await m.click('[data-carpeta="entrada"]');
    assert.match(norm(await m.innerText('.bj-fila >> nth=0')), /PEREZ JUAN.*Agregó 2 documentos/i, 'vuelve arriba de todo');
    await sinDesborde(m);
    await m.screenshot({ path: `/tmp/bandeja-lista-${nombre}.png`, fullPage: true });
    await m.click('.bj-fila >> nth=0');
    await m.waitForSelector('.bj-agregados');
    assert.match(norm(await m.innerText('.bj-agregados')), /agregó 2 documentos.*libre deuda\.pdf.*recibo\.pdf/i);
    await m.click('[data-a="ag-docs"]');
    await m.waitForSelector('.ag-docs a');
    await sinDesborde(m);
    await m.screenshot({ path: `/tmp/bandeja-abierta-${nombre}.png`, fullPage: true });
    await m.click('[data-a="ag-sol-noleida"]');
    await m.waitForSelector(`.bj-fila.nueva[data-id="${id}"]`);
    assert.deepEqual(errores, []);
  });
}

// ── «Pedir documentación» y recordatorio diario (migración 0070) ──
test('pedir documentación: un aviso por pedido, la agencia lo ve y se cierra solo al mandar algo', async () => {
  sql('delete from public.solicitudes_credito; delete from public.avisos_push_agencia');
  const t2 = await celular(); t2.sub.endpoint = 'http://127.0.0.1:54347/push/salon';
  await pedir(salon, { accion: 'aviso_suscribir', suscripcion: { endpoint: t2.sub.endpoint, keys: { p256dh: t2.sub.p256dh, auth: t2.sub.auth } } });
  const id = nueva('en_analisis'), texto = 'Falta el recibo\nde noviembre';
  assert.ok((await rpc(salon, 'panel_pedir_documentos', { p_id: id, p_texto: 'x' })).status >= 400, 'una agencia no puede');
  assert.ok((await rpc(coty, 'panel_pedir_documentos', { p_id: id, p_texto: 'x'.repeat(501) })).status >= 400);
  assert.ok((await rpc(emi, 'panel_pedir_documentos', { p_id: nueva('rechazada'), p_texto: 'x' })).status >= 400);
  assert.ok((await rpc(coty, 'panel_pedir_documentos', { p_id: id, p_texto: texto })).status < 300, 'la cuenta máster sí');
  avisos = [];
  assert.equal((await pedir(salon, { accion: 'avisar_pedido', id })).status, 400);
  assert.equal((await pedir(coty, { accion: 'avisar_pedido', id })).datos.enviados, 1);
  assert.equal((await pedir(emi, { accion: 'avisar_pedido', id })).datos.avisado, false, 'no se repite');
  assert.equal(avisos.length, 1);
  const a = JSON.parse(await descifrar(new Uint8Array(avisos[0]), t2.par, t2.auth));
  assert.equal(a.t, 'La Mutual te pide documentación');
  assert.ok(/PEREZ JUAN/.test(a.c) && !/recibo|20111111112/.test(a.c));
  const de = async () => (await pedir(salon, { accion: 'solicitudes' })).datos.solicitudes.find((x) => x.id === id);
  assert.equal((await de()).pedido.texto, texto);
  assert.equal((await pedir(salon, { accion: 'solicitud', id })).datos.solicitud.pedido.texto, texto);
  assert.equal((await pedir(otra, { accion: 'solicitudes' })).datos.solicitudes.length, 0);
  await agregar(salon, id);
  assert.equal((await de()).pedido, null);
  assert.ok(sql(`select pedido_docs->>'respondido' from public.solicitudes_credito where id = '${id}'`));
  await rpc(emi, 'panel_pedir_documentos', { p_id: id, p_texto: 'Y el DNI' });
  assert.equal((await de()).pedido.texto, 'Y el DNI');
  await rpc(emi, 'panel_pedir_documentos', { p_id: id, p_texto: '' });
  assert.equal((await de()).pedido, null);
});

test('recordatorio: solo con la clave, una vez por día, solo si hay abiertas y sin nombres', async () => {
  sql('delete from public.solicitudes_credito; update gestor.recordatorio set ultimo = null');
  const clave = sql('select clave from gestor.recordatorio');
  const llamar = async (c) => (await fetch(`${env.SUPABASE_URL}/functions/v1/recordatorio`, { method: 'POST', headers: { apikey: env.ANON_KEY, ...(c ? { 'x-recordatorio': c } : {}) } })).status;
  avisos = [];
  nueva('aprobada');
  assert.equal(await llamar(clave), 204); assert.equal(avisos.length, 0, 'sin abiertas no molesta');
  nueva('en_analisis', 'GOMEZ ANA', 4); nueva();
  const pedida = nueva('en_analisis', 'DIAZ LUIS', 1);
  await rpc(emi, 'panel_pedir_documentos', { p_id: pedida, p_texto: 'DNI' });
  assert.equal(await llamar(''), 401);
  await llamar('0'.repeat(64)); assert.equal(avisos.length, 0, 'con otra clave no sale');
  await Promise.all([llamar(clave), llamar(clave)]);
  assert.equal(await llamar(clave), 204);
  assert.equal(avisos.length, 1, 'uno por día');
  const a = JSON.parse(await descifrar(new Uint8Array(avisos[0]), tel.par, tel.auth));
  assert.equal(a.t, 'Tenés 2 solicitudes esperando respuesta');
  assert.equal(a.c, 'Además, 1 espera documentos de la agencia. La más vieja está abierta hace 4 días.');
  assert.match(a.u, /#agencias$/);
  for (const j of [emi, coty, salon]) assert.ok((await rpc(j, 'recordatorio_tomar', { p_clave: clave })).status >= 400);
});

test('pedir documentación de punta a punta (celular)', async () => {
  sql('delete from public.solicitudes_credito; delete from public.avisos_push_agencia');
  const id = nueva('pendiente'), errores = [];
  const abrir = async (ruta) => {
    const c = await browser.newContext({ locale: 'es-AR', viewport: { width: 390, height: 800 } });
    const p = await c.newPage(); p.on('pageerror', (e) => errores.push(e.message)); await p.goto(BASE + ruta); return p;
  };
  const m = await abrir('agencias/master/');
  await m.fill('#i_email', 'emi@test.local'); await m.fill('#i_clave', CLAVE); await m.click('#fIngreso button[type=submit]');
  await m.click('[data-tab="solicitudes"]'); await m.click('.bj-fila');
  await m.click('[data-a="ag-pedir"]');
  assert.match(await m.innerText('#toast'), /Escribí qué/);
  await m.fill(`[data-k="ag.pedidos.${id}"]`, 'Falta el recibo de <b>noviembre</b>');
  await m.click('[data-a="ag-pedir"]');
  await m.waitForSelector('.bj-pedido');
  await m.screenshot({ path: '/tmp/pedido-panel.png', fullPage: true });
  await m.click('#solVolver');
  assert.match(norm(await m.innerText('.bj-fila')), /Esperando documentos/i);

  const a = await abrir('agencias/');
  await a.fill('input[name=email]', 'salon@test.local'); await a.fill('input[name=clave]', CLAVE); await a.click('#fIngreso button[type=submit]');
  await a.waitForFunction(() => /\(1\)/.test(document.querySelector('[data-vista="solicitudes"]')?.textContent || ''));
  await a.click('[data-vista="solicitudes"]');
  assert.match(norm(await a.innerText('.pedido-docs')), /te pide documentación Falta el recibo de <b>noviembre<\/b>/i);
  await a.click('[data-versol]');
  await a.waitForSelector('#agregarDocs');
  await a.screenshot({ path: '/tmp/pedido-agencia.png', fullPage: true });
  await a.setInputFiles('#agregarDocs input[multiple]', [{ name: 'recibo.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) }]);
  await a.click('#btnAgregar');
  await a.waitForFunction(() => /enviado a la Mutual/.test(document.querySelector('#agregarDocs')?.textContent || ''));
  assert.equal(await a.locator('.pedido-docs').count(), 0);
  await a.click('#btnVolverSol'); await a.click('[data-vista="cotizar"]');
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await a.waitForTimeout(800);
  assert.doesNotMatch(await a.innerText('[data-vista="solicitudes"]'), /\(/, 'responder no es una novedad');
  assert.deepEqual(errores, []);
});

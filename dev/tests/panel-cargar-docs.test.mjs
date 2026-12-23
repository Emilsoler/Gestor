// La Mutual carga el título y el DNI al generar la PRENDA o los CONTRATOS (migración 0071, pedido del 23/12/2026), por si la agencia no
// los subió. Datos inventados. Requiere `dev/stack.sh up` y `node dev/serve.mjs`; la función de lectura la levanta la prueba.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { sql, limpiar, servicio, crearCuenta, entrar, env } from './helpers.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:8080/', STACK = process.env.STACK || '/home/claude/.stack';
const CLAVE = 'Clave-cargar-2026', FN = `${env.SUPABASE_URL}/functions/v1/`;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const LECTURA = { titulo: { dominio: 'AB123CD', marca: 'MARCA UNO', tipo: 'SEDAN', modelo: 'MODELO PRUEBA', anio: 2020, marca_motor: 'MARCA UNO', motor: 'MOT123456', marca_chasis: 'MARCA UNO', chasis: '8AB12345678901234', titular: 'PEREZ JUAN', titular_documento: null }, dni: null };
let browser, claude, funcion, emi, coty, salon; const pedidos = [];
const cab = (jwt) => ({ apikey: env.ANON_KEY, origin: 'http://127.0.0.1:8080', ...(jwt ? { authorization: `Bearer ${jwt}` } : {}) });
const subir = async (jwt, id, bytes = PDF) => { const f = new FormData(); f.set('id', id); f.set('archivo', new Blob([bytes]), 'titulo.pdf'); const r = await fetch(FN + 'mostrador', { method: 'POST', headers: cab(jwt), body: f }); return { status: r.status, datos: await r.json().catch(() => null) }; };
const agencia = async (cuerpo) => (await fetch(FN + 'agencias', { method: 'POST', headers: { ...cab(salon), 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })).json();
const agregar = async (id) => { const f = new FormData(); f.set('accion', 'agregar'); f.set('id', id); f.set('archivo', new Blob([PDF]), 'recibo.pdf'); return (await fetch(FN + 'agencias', { method: 'POST', headers: cab(salon), body: f })).status; };
const nueva = (estado = 'aprobada') => {
  const id = sql(`insert into public.solicitudes_credito (agencia_id, vendedor_id, agencia, cuit, denominacion, semaforo, vehiculo, anio, monto, cuotas, cuota, total, tasa, cft, estado)
    select v.agencia_id, v.id, 'Salón Uno', '20111111112', 'PEREZ JUAN', 'verde', 'Fiat Cronos 1.3', 2021, 3500000, 24, 300000, 7200000, 5, 90, 'cargando' from public.agencia_vendedores v where v.email = 'salon@test.local' returning id`);
  if (estado !== 'cargando') sql(`begin; select set_config('gestor.solicitud_envio', 'si', true); update public.solicitudes_credito set estado = 'pendiente', enviada = now() where id = '${id}'; update public.solicitudes_credito set estado = '${estado}' where id = '${id}'; commit;`);
  return id;
};

before(async () => {
  limpiar();
  sql('delete from public.solicitudes_credito; delete from public.agencias; delete from gestor.masters; update public.ajustes_agencias set habilitado = true;');
  await crearCuenta('emi@test.local', CLAVE, 'Emi');
  for (const email of ['salon@test.local', 'coty@test.local']) await servicio().auth.admin.createUser({ email, password: CLAVE, email_confirm: true });
  sql(`select gestor.autorizar_agencia('salon@test.local', 'Salón Uno', null); select gestor.autorizar_master('coty@test.local', 'Coty', false); update public.agencia_vendedores set clave_temporal = false;`);
  [emi, coty, salon] = await Promise.all(['emi', 'coty', 'salon'].map(async (x) => (await entrar(`${x}@test.local`, CLAVE)).sesion.access_token));
  claude = createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { pedidos.push(JSON.parse(b)); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(LECTURA) }] })); }); });
  await new Promise((ok) => claude.listen(54346, '127.0.0.1', ok));
  funcion = spawn(`${STACK}/deno/node_modules/.bin/deno`, ['run', '--allow-net', '--allow-env', new URL('../../supabase/functions/leer-documentos/index.ts', import.meta.url).pathname], {
    env: { ...process.env, SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_ANON_KEY: env.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_KEY, ANTHROPIC_API_KEY: 'prueba', ANTHROPIC_URL: 'http://127.0.0.1:54346', DENO_SERVE_ADDRESS: 'tcp:127.0.0.1:54336' }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:54336/', { method: 'OPTIONS' }); break; } catch { await new Promise((ok) => setTimeout(ok, 200)); } }
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
});
after(async () => { await browser?.close(); funcion?.kill(); claude?.close(); });

test('permisos: solo la Mutual, solo una solicitud enviada, solo PDF o JPG y hasta 40', async () => {
  const id = nueva();
  assert.equal((await subir('', id)).status, 401);
  assert.equal((await subir(salon, id)).status, 403, 'una agencia no puede usar esta función');
  assert.equal((await subir(emi, id, Buffer.from('<html>no</html>'))).status, 415);
  assert.equal((await subir(emi, nueva('cargando'))).status, 404);
  assert.equal(sql(`select jsonb_array_length(archivos) from public.solicitudes_credito where id = '${id}'`), '0');
  assert.equal((await subir(emi, id)).status, 200);
  assert.equal((await subir(coty, id)).status, 200, 'la cuenta máster también');
  sql(`update public.solicitudes_credito set archivos = (select jsonb_agg('{"slot":"documentacion"}'::jsonb) from generate_series(1, 40)) where id = '${id}'`);
  assert.equal((await subir(emi, id)).datos.error, 'cantidad');
});

test('lo que carga la Mutual no es una novedad de la agencia, no cierra lo pedido y la agencia no lo ve', async () => {
  const id = nueva();
  sql(`update public.solicitudes_credito set pedido_docs = '{"texto":"falta el recibo","momento":"2026-12-22T10:00:00Z"}' where id = '${id}'`);
  const estado = () => sql(`select novedad::text || '|' || (pedido_docs ? 'respondido')::text from public.solicitudes_credito where id = '${id}'`);
  const antes = estado();
  assert.equal((await subir(emi, id)).status, 200);
  assert.equal(estado(), antes);
  assert.deepEqual((await agencia({ accion: 'solicitud', id })).solicitud.archivos, []);
  assert.equal(await agregar(id), 200);
  assert.notEqual(estado(), antes); assert.match(estado(), /true$/);
  assert.deepEqual((await agencia({ accion: 'solicitud', id })).solicitud.archivos.map((a) => a.nombre), ['recibo.pdf']);
  assert.equal((await agencia({ accion: 'agregar_listo', id })).avisados, 1, 'el aviso cuenta solo lo de la agencia');
});

for (const [nombre, viewport] of [['pc', { width: 1280, height: 900 }], ['celular', { width: 390, height: 800 }]]) {
  test(`de punta a punta: cargar, leer y completar (${nombre})`, async () => {
    sql('delete from public.solicitudes_credito'); pedidos.length = 0;
    const id = nueva(); assert.equal(await agregar(id), 200);
    const c = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Cordoba', viewport, acceptDownloads: true });
    const p = await c.newPage(), errores = [], bajadas = []; p.on('download', (d) => bajadas.push(d)); p.on('pageerror', (e) => errores.push(e.message));
    await p.goto(BASE + 'agencias/master/');
    await p.fill('#i_email', 'emi@test.local'); await p.fill('#i_clave', CLAVE); await p.click('#fIngreso button[type=submit]');
    await p.click('[data-tab="solicitudes"]'); await p.click('[data-carpeta="aprobadas"]'); await p.click(`.bj-fila[data-id="${id}"]`);
    await p.click('[data-a="ag-gen-abrir"]');
    await p.waitForSelector('[data-gencanasta="titulo"]');
    const dt = await p.evaluateHandle((b) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], 'titulo.pdf', { type: 'application/pdf' })); return d; }, PDF.toString('base64'));
    await p.dispatchEvent('[data-gencanasta="titulo"]', 'drop', { dataTransfer: dt });
    await p.waitForSelector('[data-gencanasta="titulo"] li');
    const foto = await p.screenshot();
    await p.setInputFiles('input[data-genfile="dni"]:not([capture])', [{ name: 'dni.png', mimeType: 'image/png', buffer: foto }, { name: 'otro.png', mimeType: 'image/png', buffer: foto }]);
    await p.waitForFunction(() => document.querySelectorAll('[data-gencanasta="dni"] li').length === 2);
    await p.click('[data-gencanasta="dni"] li:nth-child(2) button');
    await p.waitForFunction(() => document.querySelectorAll('[data-gencanasta="dni"] li').length === 1);
    // Cerrar y volver a abrir no pierde lo elegido.
    await p.click('[data-a="ag-gen-cerrar"]'); await p.click('[data-a="ag-gen-abrir"]');
    assert.equal(await p.locator('.dir-archivos li').count(), 2);
    assert.equal(sql(`select jsonb_array_length(archivos) from public.solicitudes_credito where id = '${id}'`), '1', 'hasta «Leer» no se guarda nada');
    await p.fill('[data-k="ag.gen.p.vehiculo.marca"]', 'ESCRITA A MANO');
    await p.locator('.ag-gen-leer').screenshot({ path: `/tmp/cargar-${nombre}.png` });
    // Si un archivo no se pudo guardar, queda en la lista y al reintentar no se repite el que ya está.
    let n = 0; await p.route('**/functions/v1/mostrador', (r) => (r.request().method() === 'POST' && ++n === 2 ? r.fulfill({ status: 502, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"almacen","mensaje":"No se pudo guardar el archivo."}' }) : r.continue()));
    await p.click('[data-a="ag-gen-leer"]');
    await p.waitForSelector('.ag-gen-leer [role="alert"]');
    assert.equal(await p.locator('.dir-archivos li').count(), 1); assert.equal(pedidos.length, 0);
    await p.click('[data-a="ag-gen-leer"]');
    await p.waitForSelector('.ag-gen-leido');
    assert.equal(sql(`select string_agg(a->>'nombre' || coalesce(':' || (a->>'mutual'), ''), ',') from public.solicitudes_credito, jsonb_array_elements(archivos) a where id = '${id}'`),
      'recibo.pdf,Título del auto - titulo.pdf:true,DNI (frente y dorso) - dni.jpg:true');
    const vistos = pedidos[0].messages[0].content.filter((b) => b.type === 'text').map((b) => b.text);
    assert.match(vistos[0], /Título del auto/); assert.match(vistos[1], /DNI/); assert.match(vistos[2], /recibo/, 'lo de la Mutual se lee primero');
    assert.equal(await p.inputValue('[data-k="ag.gen.p.vehiculo.motor"]'), 'MOT123456');
    assert.equal(await p.inputValue('[data-k="ag.gen.p.vehiculo.marca"]'), 'ESCRITA A MANO', 'no pisa lo escrito');
    assert.equal(await p.locator('.dir-archivos li').count(), 0);
    await p.locator('.ag-gen-leer').screenshot({ path: `/tmp/leido-${nombre}.png` });
    await p.click('[data-a="ag-docs"]'); await p.waitForSelector('.ag-docs');
    assert.equal(((await p.innerText('.ag-docs')).match(/cargado por la Mutual/g) || []).length, 2);
    // Un solo botón baja todo, cada cosa en su PDF; casado/a suma el asentimiento.
    await p.selectOption('[data-k="ag.gen.p.deudor.estadoCivil"]', 'casado'); await p.waitForSelector('[data-k="ag.gen.p.asentimiento.lugar"]');
    assert.equal(await p.locator('[data-k="ag.gen.p.conyuge.nombre"]').count(), 1);
    await p.locator('.ag-gen').screenshot({ path: `/tmp/unboton-${nombre}.png` });
    await p.click('[data-a="ag-gen-pdf"]');
    for (let i = 0; i < 50 && bajadas.length < 5; i++) await p.waitForTimeout(200);
    assert.deepEqual(bajadas.map((d) => d.suggestedFilename().replace(/^\d{6} - /, '')).sort(), ['Asentimiento conyugal - PEREZ JUAN.pdf', 'Contratos de prenda - PEREZ JUAN.pdf', 'Formulario 03 - PEREZ JUAN.pdf', 'Hoja a continuacion y anexo - PEREZ JUAN.pdf', 'Solicitud y recibo - PEREZ JUAN.pdf']);
    if (process.env.GUARDAR_PDF && nombre === 'pc') for (const d of bajadas) await d.saveAs(`${process.env.GUARDAR_PDF}/${d.suggestedFilename()}`);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sin desborde lateral');
    assert.deepEqual(errores, []);
    await c.close();
  });
}

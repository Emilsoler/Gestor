// Avisos de las solicitudes en un navegador real: la agencia activa los avisos en «Mis solicitudes», la Mutual aprueba
// desde el panel máster y al «celular» de la agencia le llega el aviso; al tocar «Salir», el celular se da de baja.
// El servidor de avisos del navegador se reemplaza por uno local (PushManager simulado): el aviso que manda la función
// llega cifrado a 127.0.0.1:54348 y se descifra con las claves del celular de mentira.
// Requiere `dev/stack.sh up` y `node dev/serve.mjs`. Con un Chrome del sistema: CHROME=/usr/bin/google-chrome.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { sql, limpiar, servicio, crearCuenta } from './helpers.mjs';
import { celular, descifrar } from './push-lector.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const AG = 'salon-avisos@test.local', CLAVE = 'Agencia-avisos-2026';
const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
let browser, tel, sol;
const avisos = [], errores = [];
const servidor = http.createServer((req, res) => {
  const partes = [];
  req.on('data', (c) => partes.push(c));
  req.on('end', () => { avisos.push({ url: req.url, cuerpo: Buffer.concat(partes) }); res.writeHead(201).end(); });
});

before(async () => {
  limpiar();
  sql(`delete from public.avisos_push_agencia; delete from public.solicitudes_credito; delete from public.agencias; update public.ajustes_agencias set habilitado = true;`);
  await new Promise((ok) => servidor.listen(54348, '127.0.0.1', ok));
  await crearCuenta('emi@test.local', 'Clave-de-prueba-2026', 'Emi');
  const { error } = await servicio().auth.admin.createUser({ email: AG, password: CLAVE, email_confirm: true });
  assert.ifError(error);
  sql(`select gestor.autorizar_agencia('${AG}', 'Salón Avisos', null); update public.agencia_vendedores set clave_temporal = false where email = '${AG}'`);
  sol = sql(`insert into public.solicitudes_credito (agencia_id, vendedor_id, agencia, cuit, denominacion, semaforo, vehiculo, anio, monto, cuotas, cuota, total, tasa, cft, estado)
    select a.id, v.id, a.nombre, '20111111112', 'PEREZ JUAN', 'verde', 'Fiat Cronos 1.3', 2021, 3500000, 24, 300000, 7200000, 5, 90, 'pendiente'
      from public.agencias a join public.agencia_vendedores v on v.agencia_id = a.id where a.email = '${AG}' returning id`);
  tel = await celular();
  tel.sub.endpoint = 'http://127.0.0.1:54348/push/celular-de-la-agencia';
  const exe = process.env.CHROME || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
  browser = await chromium.launch(exe ? { executablePath: exe } : {});
});
after(async () => { await browser?.close(); servidor.close(); });

test('la agencia activa los avisos, la Mutual aprueba y le llega el aviso; al salir se da de baja', async () => {
  // ── La agencia, en el celular ──
  const c = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Cordoba', viewport: { width: 390, height: 800 } });
  await c.addInitScript((sub) => {
    let permiso = 'default', actual = null;
    Object.defineProperty(Notification, 'permission', { get: () => permiso });
    Notification.requestPermission = async () => (permiso = 'granted');
    PushManager.prototype.getSubscription = async () => actual;
    PushManager.prototype.subscribe = async () => (actual = {
      endpoint: sub.endpoint,
      toJSON: () => ({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }),
      unsubscribe: async () => { actual = null; return true; },
    });
  }, tel.sub);
  const p = await c.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + 'agencias/');
  await p.waitForSelector('#fIngreso');
  await p.fill('#fIngreso [name=email]', AG); await p.fill('#fIngreso [name=clave]', CLAVE);
  await p.click('#fIngreso button[type=submit]');
  await p.waitForSelector('[data-vista="solicitudes"]');
  await p.click('[data-vista="solicitudes"]');
  await p.waitForSelector('[data-aviso="activar"]');
  assert.match(norm(await p.textContent('.avisos-cel')), /avisemos en el celular cuando la Mutual pase una solicitud a revisión, la apruebe o la rechace/);
  await p.screenshot({ path: '/tmp/avisos-inactivo.png', fullPage: true });
  await p.click('[data-aviso="activar"]');
  await p.waitForSelector('[data-aviso="probar"]');
  assert.match(norm(await p.textContent('.avisos-cel')), /Avisos activados/);
  assert.equal(sql(`select count(*) from public.avisos_push_agencia where endpoint = '${tel.sub.endpoint}'`), '1');
  await p.screenshot({ path: '/tmp/avisos-activo.png', fullPage: true });

  // ── La Mutual aprueba desde el panel ──
  const m = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Cordoba', viewport: { width: 1280, height: 900 } });
  const q = await m.newPage();
  q.on('pageerror', (e) => errores.push(e.message));
  await q.goto(BASE + 'agencias/master/');
  await q.fill('#i_email', 'emi@test.local'); await q.fill('#i_clave', 'Clave-de-prueba-2026'); await q.click('#fIngreso button[type=submit]');
  await q.waitForSelector('[data-tab="solicitudes"]');
  await q.click('[data-tab="solicitudes"]');
  await q.click(`.bj-fila[data-id="${sol}"]`);
  const aprobar = q.locator(`[data-a="ag-resolver"][data-id="${sol}"][data-estado="aprobada"]`);
  await aprobar.waitFor();
  await aprobar.click();
  await q.waitForFunction(() => /le llegó el aviso al celular de la agencia/.test(document.body.textContent));
  assert.equal(sql(`select estado from public.solicitudes_credito where id = '${sol}'`), 'aprobada');
  assert.equal(avisos.length, 1);
  const d = JSON.parse(await descifrar(new Uint8Array(avisos[0].cuerpo), tel.par, tel.auth));
  assert.equal(d.t, 'Solicitud aprobada');
  assert.match(d.c, /^PEREZ JUAN · Fiat Cronos 1\.3 2021 · \$ 3\.500\.000 en 24 cuotas/);
  assert.ok(!/20111111112/.test(JSON.stringify(d)), 'sin el CUIT');

  // ── La agencia sale: el celular deja de recibir los avisos de esta cuenta ──
  await p.click('#btnSalir');
  await p.waitForSelector('#fIngreso');
  assert.equal(sql(`select count(*) from public.avisos_push_agencia`), '0');
  assert.deepEqual(errores, []);
});

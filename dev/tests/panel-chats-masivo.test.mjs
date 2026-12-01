// «Nueva conversación» del panel máster a varias agencias a la vez (pedido de la persona del 01/12/2026): tarjetas que se
// tildan y destildan, «Seleccionar todas», confirmación antes de mandar y reintento solo de las que fallaron.
// Requiere `dev/stack.sh up` y `node dev/serve.mjs`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { sql, crearCuenta, limpiar, servicio } from './helpers.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const CORREO = 'masivo@test.local', CLAVE = 'Clave-masivo-2026';
const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
let browser;

before(async () => {
  limpiar();
  sql(`delete from public.chats_agencia; delete from public.cotizaciones_agencia; delete from public.solicitudes_credito; delete from public.agencias;
       update public.ajustes_agencias set habilitado = true, chat_habilitado = true;`);
  await crearCuenta(CORREO, CLAVE, 'Emi');
  for (const [i, nombre] of ['Alfa', 'Beta', 'Gama'].entries()) {
    const email = `masivo-ag${i}@test.local`;
    await servicio().auth.admin.createUser({ email, password: 'Agencia-masivo-2026', email_confirm: true });
    sql(`select gestor.autorizar_agencia('${email}', '${nombre}', gestor.hoy())`);
  }
  const exe = process.env.CHROME || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
  browser = await chromium.launch(exe ? { executablePath: exe } : {});
});
after(async () => { await browser?.close(); });

for (const [nombre, viewport] of [['celular', { width: 390, height: 800 }], ['pc', { width: 1280, height: 900 }]]) {
  test(`mensaje a varias agencias (${nombre})`, async () => {
    sql('delete from public.chats_agencia');
    const c = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Cordoba', viewport });
    const p = await c.newPage();
    const errores = [];
    p.on('pageerror', (e) => errores.push(e.message));
    await p.goto(BASE + 'agencias/master/');
    await p.fill('#i_email', CORREO); await p.fill('#i_clave', CLAVE); await p.click('#fIngreso button[type=submit]');
    await p.click('[data-tab="chats"]');
    await p.click('[data-a="ag-chat-nuevo"]');
    await p.waitForSelector('.ag-dest');
    const elegidas = () => p.locator('.ag-dest[aria-pressed="true"]').count();
    const casillero = '[data-a="ag-chat-todas"]';
    const texto = '[data-k="ag.chat.nuevo.texto"]';
    const mensajes = () => sql(`select count(*) from public.mensajes_agencia where de = 'mutual'`);

    // Elegir de a una, destildar y «Seleccionar todas».
    await p.click('.ag-dest >> nth=0'); await p.click('.ag-dest >> nth=1');
    assert.equal(await elegidas(), 2);
    assert.equal(await p.isChecked(casillero), false);
    await p.click('.ag-dest >> nth=1');
    assert.equal(await elegidas(), 1);
    await p.click(casillero);
    assert.equal(await elegidas(), 3);
    assert.equal(await p.isChecked(casillero), true);
    await p.click(casillero);
    assert.equal(await elegidas(), 0);
    await p.click('[data-a="ag-chat-iniciar"]');
    assert.match(norm(await p.innerText('.ag-nuevo-chat')), /Elegí a quién escribirle/);
    await p.click(casillero);

    // A varias pide confirmación; «No, volver» no manda nada y conserva lo escrito.
    await p.fill(texto, 'Aviso para todas.');
    await p.click('[data-a="ag-chat-iniciar"]');
    await p.waitForSelector('[data-a="ag-chat-confirmar"]');
    await p.screenshot({ path: `/tmp/masivo-confirmar-${nombre}.png`, fullPage: true });
    await p.click('[data-a="ag-chat-no-enviar"]');
    assert.equal(mensajes(), '0');
    assert.equal(await p.inputValue(texto), 'Aviso para todas.');

    // Falla una: quedan las otras enviadas y elegida solo la que falló; el reintento no duplica.
    let n = 0;
    await p.route('**/functions/v1/agencias', async (r) => {
      if (r.request().postData()?.includes('chat_iniciar') && ++n === 2) return r.abort();
      return r.continue();
    });
    await p.click('[data-a="ag-chat-iniciar"]'); await p.click('[data-a="ag-chat-confirmar"]');
    await p.waitForFunction(() => /Se envió a 2 de 3/.test(document.querySelector('.ag-nuevo-chat')?.textContent || ''));
    assert.equal(await elegidas(), 1);
    assert.equal(mensajes(), '2');
    await p.screenshot({ path: `/tmp/masivo-falla-${nombre}.png`, fullPage: true });
    await p.click('[data-a="ag-chat-iniciar"]'); // queda una sola: se manda sin confirmar y abre su conversación
    await p.waitForSelector('#agChatTexto');
    assert.equal(mensajes(), '3');
    assert.equal(sql('select count(distinct chat_id) from public.mensajes_agencia'), '3');

    // Con una conversación sin atender, la confirmación la avisa; al final, un mensaje a cada una.
    sql(`update public.chats_agencia set estado = 'espera' where agencia = 'Beta'`);
    await p.click('[data-a="ag-chat-volver"]');
    await p.click('[data-a="ag-chat-nuevo"]');
    await p.click(casillero); await p.fill(texto, 'Segundo aviso.');
    await p.click('[data-a="ag-chat-iniciar"]');
    await p.waitForSelector('[data-a="ag-chat-confirmar"]');
    assert.match(norm(await p.innerText('.ag-nuevo-chat')), /Ojo: Beta tiene algo sin atender/);
    await p.click('[data-a="ag-chat-confirmar"]');
    await p.waitForSelector('.ag-nuevo-chat', { state: 'detached' });
    assert.match(norm(await p.innerText('#toast')), /Mensaje enviado a 3 destinatarios/);
    assert.equal(mensajes(), '6');

    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'sin desborde lateral');
    assert.deepEqual(errores, []);
    await c.close();
  });
}

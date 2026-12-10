// Pruebas de punta a punta: la app en un navegador real contra GoTrue y PostgREST reales.
// Requiere `dev/stack.sh up` y `node dev/serve.mjs` (la app en http://127.0.0.1:8080).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { sql, servicio, limpiar, env, crearCuenta } from './helpers.mjs';
import { MODELOS } from '../../docs/oficio.js';

const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const EMAIL = 'emi@test.local';
const CLAVE = 'Una-clave-larga-2026';
const hoy = new Date();
const dia = (n) => { const d = new Date(hoy); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

const claveTemporal = 'Provisoria-del-panel-1';
let browser, ctx, page;
const errores = [];

function vigilar(p, nombre) {
  p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|503|Failed to load resource/i.test(m.text())) errores.push(`[${nombre}] ${m.text()}`); });
  p.on('pageerror', (e) => errores.push(`[${nombre}] ${e.message}`));
}
async function nuevoContexto(opciones = {}) {
  const c = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Cordoba', viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...opciones });
  const p = await c.newPage();
  vigilar(p, opciones.nombre || 'pc');
  return { c, p };
}
async function entrar(p, email, clave, consulta = '#vista=lista') {
  await p.goto(BASE + consulta);
  await p.waitForSelector('#fIngreso');
  await p.fill('#i_email', email);
  await p.fill('#i_clave', clave);
  await p.click('#fIngreso button[type=submit]');
}
const caido = (v) => fetch(`${env.SUPABASE_URL}/__caido`, { method: 'POST', body: JSON.stringify({ caido: v }) });
const tiempoReal = (v) => fetch(`${env.SUPABASE_URL}/__realtime`, { method: 'POST', body: JSON.stringify({ activo: v }) });
const toast = (p, texto) => p.waitForFunction((t) => { const e = document.querySelector('#toast'); return e && !e.hidden && e.textContent.includes(t); }, texto, { timeout: 8000 });
const fila = (p, expte) => p.locator(`#main .causa[data-id="${expte}"]`);
const sinFiltro = async (p) => { const c = p.locator('#stats .stat[data-q="u:Casillero"][aria-pressed="true"]'); if (await c.count()) await c.click(); }; // Causas abre filtrada por Casillero
const abrir = async (p, expte) => { if (!(await p.locator('#main .causas').count())) { await p.click('#vLista'); await p.waitForSelector('#main .causas'); } await sinFiltro(p); await fila(p, expte).locator('.causa-info h3').click(); await p.waitForSelector('.panel'); };
/** Abre una sección de la ficha desde la botonera (si ya está abierta, la deja). */
const seccion = async (p, k) => { if (!(await p.locator('#botonera').count())) return; const b = p.locator(`#botonera [data-k="${k}"]`); if (await b.getAttribute('aria-expanded') !== 'true') await b.click(); };
const cerrado = (p) => p.waitForSelector('#drawer', { state: 'hidden' });
const enfocado = (p) => p.evaluate(() => document.activeElement?.id);
async function leer(descarga) { const partes = []; for await (const c of await descarga.createReadStream()) partes.push(c); return Buffer.concat(partes); }
/** Las partes de un .zip guardado sin comprimir, como los .xlsx que arma la app: { nombre: texto }. */
function leerZip(buf) {
  const partes = {};
  for (let i = 0; i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50;) {
    assert.equal(buf.readUInt16LE(i + 8), 0, 'parte sin comprimir');
    const tam = buf.readUInt32LE(i + 18), n = buf.readUInt16LE(i + 26), extra = buf.readUInt16LE(i + 28), desde = i + 30 + n + extra;
    partes[buf.toString('utf8', i + 30, i + 30 + n)] = buf.toString('utf8', desde, desde + tam);
    i = desde + tam;
  }
  return partes;
}

before(async () => {
  await caido(false); await tiempoReal(false);
  limpiar();
  await crearCuenta(EMAIL, claveTemporal, 'Emi', true); // creada con una clave provisoria: la app obliga a cambiarla
  sql(`begin; select set_config('gestor.autor', 'Semilla', true);
    insert into public.causas (expte, actor, demandado, tipo, nom, oficina, ubicacion, estado, cautelar, situacion, proxima, vence, ultima, fecha, historial) values
     ('1001','AMB','ALFA ANA','EJECUTIVO','1','OEP','Casillero','1.1 Demanda','Sin Cautelar','En trámite','Pedir embargo','${dia(-2)}','Dimos cédula','${dia(-40)}','[{"fecha":"${dia(-40)}","texto":"Dimos cédula"}]'),
     ('1002','AMB','BETA BRUNO','PRENDARIO','2','OEP','A despacho','4. Ejecución de Sentencia','Vehículo secuestrado','En trámite','',null,'Ejecutamos sentencia','${dia(-5)}','[]'),
     ('1003','AMB','GAMA CARLA','EJECUTIVO','3','OEP VM','Casillero','3. Sentencia','Sin Cautelar','Archivada','',null,'Archivo','${dia(-200)}','[]'),
     ('1004','AMB','<img src=x onerror="window.__xss=1"> DELTA','EJECUTIVO','1','OEP','Casillero','2. No oposición de excepciones','Embargo de sueldo','En trámite','Enviar cédulas','${dia(3)}','Solicitamos embargo','${dia(-1)}','[]');
    insert into public.plantillas (id, titulo, cuerpo) values ('aprobacion', 'Solicita aprobación', 'En autos {{caratula}}, expediente {{expediente}} de la {{nominacion}} nominación.');
    commit;`);
  browser = await chromium.launch();
  ({ c: ctx, p: page } = await nuevoContexto());
});
after(async () => { await caido(false); await tiempoReal(false); await browser?.close(); });

test('ingreso: clave equivocada, clave temporal y elección de la definitiva', async () => {
  await entrar(page, EMAIL, 'no-es-la-clave');
  await page.waitForFunction(() => document.querySelector('#i_error')?.textContent.includes('Email o contraseña incorrectos'));
  await page.fill('#i_clave', claveTemporal);
  await page.click('#fIngreso button[type=submit]');
  await page.waitForSelector('#fClave');
  // validaciones
  await page.fill('#n_clave', 'corta'); await page.fill('#n_clave2', 'corta'); await page.click('#fClave button[type=submit]');
  assert.match(await page.textContent('#i_error'), /10 caracteres/);
  await page.fill('#n_clave', CLAVE); await page.fill('#n_clave2', CLAVE + 'x'); await page.click('#fClave button[type=submit]');
  assert.match(await page.textContent('#i_error'), /no coinciden/);
  await page.fill('#n_clave2', CLAVE); await page.click('#fClave button[type=submit]');
  await page.waitForSelector('#main .causas');
  assert.equal(sql(`select clave_temporal from gestor.miembros where email='${EMAIL}'`), 'f');
  assert.equal(await page.locator('#ingresoCuerpo input').count(), 0, 'la clave no queda en la página');
});

test('listado: abre en Casillero (sin las de acuerdo) y, sin filtro, todas menos las archivadas', async () => {
  assert.equal(await page.locator('#stats .stat[data-q="u:Casillero"]').getAttribute('aria-pressed'), 'true', 'abre filtrada por Casillero');
  await sinFiltro(page);
  assert.equal(await page.locator('#main .causa').count(), 3);
  assert.match(await page.textContent('#sub'), /3 causas/);
  const ids = () => page.locator('#main .causa').evaluateAll((rs) => rs.map((r) => r.dataset.id));
  assert.equal((await ids()).includes('1003'), false, 'la archivada no se muestra');
  // las archivadas están en su tarjeta, al pie del listado: se abre aparte y se vuelve con «Volver»
  assert.match(await page.locator('#main .causa-arch').textContent(), /Archivadas\s*1/);
  await page.click('#main .causa-arch');
  assert.deepEqual(await ids(), ['1003']);
  assert.match(await fila(page, '1003').locator('.tag').allTextContents().then((t) => t.join('|')), /Archivada/);
  await page.click('#main .causa-arch'); // «Volver a las causas»
  assert.equal(await page.locator('#main .causa').count(), 3);
  // sin filtros ni resumen: lo que se ve es la lista entera y el buscador
  for (const sel of ['#chips', '#fEstado', '#fNom', '#btnFiltros']) assert.equal(await page.locator(sel).isVisible(), false, sel + ' no se muestra');
  // debajo del buscador: Casillero, A despacho, Martillero designado y Acuerdos, que filtran la lista al tocarlas
  assert.deepEqual(await page.locator('#stats .stat span').allTextContents(), ['Casillero', 'A despacho', 'Martillero designado', 'Acuerdos']);
  const n = async (k) => Number(await page.textContent(`#stats .stat[data-q="${k}"] b`));
  for (const k of ['u:Casillero', 'u:A despacho', 'mart', 'acu']) {
    await page.click(`#stats .stat[data-q="${k}"]`);
    assert.equal(await page.locator('#main .causa').count(), await n(k), k + ': la lista tiene tantas como dice la tarjeta');
    await page.click(`#stats .stat[data-q="${k}"]`); // tocarla de nuevo saca el filtro
    assert.equal(await page.locator('#main .causa').count(), 3);
  }
  await page.fill('#q', 'beta');
  assert.equal(await page.locator('#main .causa').count(), 1);
  await page.fill('#q', '');
  assert.equal(await page.locator('#main .causa').count(), 3);
  // cada tarjeta muestra la carátula, el expediente con el juzgado, la última acción con su fecha y la próxima acción si la tiene
  assert.equal(await page.locator('#main .causa[data-id="1004"] .causa-linea').textContent(), 'Expte. N° 1004 · Juzg. 1° Nom. OEP');
  assert.match(await page.locator('#main .causa[data-id="1002"] .causa-ult').textContent(), /Ejecutamos sentencia/);
  assert.match(await page.locator('#main .causa[data-id="1004"] .causa-prox').textContent(), /Próxima acción\s*Enviar cédulas/);
  assert.equal(await page.locator('#main .causa[data-id="1002"] .causa-prox').count(), 0, 'sin próxima acción, no hay renglón');
  assert.equal((await page.locator('#main .causa[data-id="1002"] [data-lista]').allTextContents()).join('|'), 'Acción cautelar');
});

test('pasar a despacho / a casillero: un toque en la tarjeta o en la ficha, se guarda solo', async () => {
  const ubi = () => sql(`select ubicacion from public.causas where expte='1004'`);
  await sinFiltro(page);
  await fila(page, '1004').locator('[data-mover]').click(); await toast(page, 'pasó a despacho');
  assert.equal(ubi(), 'A despacho');
  assert.equal(await page.locator('.panel').count(), 0, 'no abre la ficha');
  await abrir(page, '1004');
  await page.fill('#h_texto', 'sin guardar');
  await page.click('.panel [data-mover]'); await toast(page, 'pasó a casillero');
  assert.equal(ubi(), 'Casillero');
  assert.equal(await page.inputValue('#c_ubicacion'), 'Casillero');
  assert.equal(await page.inputValue('#h_texto'), 'sin guardar', 'lo escrito en la ficha no se pierde');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.equal(ubi(), 'Casillero');
});

test('inicio: nombre, frase con busto, acciones rápidas y las fotos; la app abre siempre ahí', async () => {
  const { c, p } = await nuevoContexto({ nombre: 'inicio' });
  await entrar(p, EMAIL, CLAVE, '');
  await p.waitForSelector('#main .presenta');
  assert.match(await p.textContent('#nombre'), /Dr\. Soler\s*Emiliano/);
  assert.equal(await p.textContent('.prof'), 'Abogado');
  assert.ok((await p.textContent('.frase p')).length > 10);
  assert.match(await p.getAttribute('.busto', 'src'), /^img\/(socrates|platon|aristoteles)\.jpg$/);
  assert.deepEqual(await p.locator('.acciones-rapidas .btn').allTextContents(), ['+Nueva causa', '+Nuevo escrito para el SAC', '+Nuevo acuerdo de pago']);
  assert.deepEqual(await p.locator('.tile span').allTextContents(), ['Causas', 'Agenda', 'Acuerdos', 'Plantillas', 'Créditos y Cobros', 'Jurisprudencia', 'SAC', 'Planillas Judiciales', 'Legislación', 'Jueces de Paz']);
  assert.equal(await p.getAttribute('.t-cobros', 'href'), 'cobranzas/');
  assert.match(await p.getAttribute('.t-sac', 'href'), /justiciacordoba\.gob\.ar/);
  assert.equal(await p.locator('#stats, #toolbar').evaluateAll((es) => es.every((e) => e.offsetParent === null)), true, 'sin resumen ni buscador en el inicio');
  // cada tarjeta lleva a su pantalla
  await p.click('.t-causas'); await p.waitForSelector('#main .causas'); await p.click('#vInicio');
  await p.click('.t-agenda'); await p.waitForSelector('#main .agenda'); await p.click('#vInicio');
  await p.click('.t-acuerdos'); await p.waitForSelector('#main .empty, #main .acuerdos, #main [data-ac]'); await p.click('#vInicio');
  await p.click('.t-plantillas'); await p.waitForSelector('.panel'); await p.keyboard.press('Escape'); await cerrado(p);
  await p.click('.t-legislacion'); await p.waitForSelector('#main .leyes');
  assert.deepEqual(await p.locator('.ley b').allTextContents(), ['InfoLeg', 'CCCN', 'LCT', 'CPLCBA', 'CPCCBA', 'Prenda', 'Pagaré', 'Cheques', 'Aranceles', 'LDC', 'Mutuales']);
  assert.equal(await p.getAttribute('.ley >> nth=0', 'href'), 'https://www.infoleg.gob.ar/');
  await p.click('#vInicio');
  await p.click('.t-jurisprudencia'); await p.waitForSelector('#fJuris');
  assert.equal(await p.isDisabled('#jq'), true, 'el buscador de jurisprudencia queda desactivado'); // pedido de la persona del 11/11/2026
  // acciones rápidas
  await p.click('#vInicio'); await p.click('[data-inicio=causa]'); await p.waitForSelector('.panel'); await p.keyboard.press('Escape'); await cerrado(p);
  await p.click('[data-inicio=acuerdo]'); await p.waitForSelector('#na_deudor'); await p.click('#vInicio');
  assert.equal(await p.locator('#btnChat').isVisible(), true, 'Claude es un botón flotante');
  await p.click('[data-inicio=escrito]'); await p.waitForSelector('#charla');
  assert.match(await p.inputValue('#chatTexto'), /escrito para presentar en el SAC/);
  await c.close();
});

test('un dato con HTML se muestra como texto, no se ejecuta', async () => {
  assert.match(await fila(page, '1004').textContent(), /<img src=x onerror=/);
  assert.equal(await page.locator('#main img').count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
});

test('la sesión se mantiene al recargar', async () => {
  await page.reload();
  await page.waitForSelector('#main .causas');
  assert.equal(await page.locator('#fIngreso').count(), 0);
});

test('nueva causa: validaciones, alta y autoría', async () => {
  await page.click('#fabNew'); await page.waitForSelector('.panel');
  await seccion(page, 'datos');
  await page.fill('#c_actor', ''); // sin actor ni demandado no hay con qué nombrarla
  await page.click('.ppie [data-act=save]'); await toast(page, 'Falta el actor o el demandado');
  await seccion(page, 'datos');
  await page.fill('#c_actor', 'AMB');
  await seccion(page, 'datos');
  await page.fill('#c_demandado', 'OMEGA OSCAR'); await page.fill('#c_expte', '12-A');
  await page.click('.ppie [data-act=save]'); await toast(page, 'numérico');
  await seccion(page, 'datos');
  await page.fill('#c_expte', '1001');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Ya existe una causa');
  await seccion(page, 'datos');
  await page.fill('#c_expte', '2001'); await page.fill('#c_nom', '2');
  await page.fill('#c_proxima', 'Notificar'); await page.fill('#c_vence', dia(10));
  // una causa nueva arranca en la primera etapa, en el casillero, sin cautelar y en trámite
  assert.deepEqual([await page.inputValue('#c_ubicacion'), await page.inputValue('#c_estado'), await page.inputValue('#c_cautelar'), await page.inputValue('#c_situacion')],
    ['Casillero', '0. Iniciamos', 'Sin Cautelar', 'En trámite']);
  await seccion(page, 'datos');
  await page.selectOption('#c_cautelar', 'Embargo de sueldo');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Causa creada'); await cerrado(page);
  assert.match(await fila(page, '2001').textContent(), /OMEGA OSCAR/);
  assert.equal(sql(`select concat_ws('|', demandado, ubicacion, estado, cautelar, situacion, proxima, vence, actualizado_por) from public.causas where expte='2001'`),
    `OMEGA OSCAR|Casillero|0. Iniciamos|Embargo de sueldo|En trámite|Notificar|${dia(10)}|Emi`);
});

test('causa sin demandado: se guarda, se nombra por el actor y se puede editar', async () => {
  await page.click('#fabNew'); await page.waitForSelector('.panel');
  await seccion(page, 'datos');
  await page.fill('#c_actor', 'PEREZ PABLO'); await page.fill('#c_tipo', 'DECLARATORIA DE HEREDEROS');
  await seccion(page, 'datos');
  await page.fill('#c_expte', '3001'); await page.fill('#c_nom', '1'); await page.fill('#c_oficina', 'SECRETARIA 2');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Causa creada'); await cerrado(page);
  assert.equal(sql(`select actor || '|' || demandado || '|' || tipo from public.causas where expte='3001'`), 'PEREZ PABLO||DECLARATORIA DE HEREDEROS');
  // en el listado el nombre es el actor, sin "c/", y ordena entre los demandados
  assert.equal(await fila(page, '3001').locator('h3').textContent(), 'PEREZ PABLO');
  assert.equal(await fila(page, '3001').locator('.causa-linea').textContent(), 'Expte. N° 3001 · Juzg. 1° Nom. SECRETARIA 2');
  // la lista de causas de los acuerdos la nombra igual
  await page.click('#vAcuerdos');
  await page.click('[data-ac=nuevo]'); // el formulario de un acuerdo nuevo
  assert.equal(await page.locator('#na_expte option[value="3001"]').textContent(), 'PEREZ PABLO · 3001');
  await page.click('[data-ac=nuevo]'); // Cancelar
  assert.equal(await page.locator('#na_expte').count(), 0);
  await page.click('#vLista');
  // en el celular, la tarjeta también
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForSelector('#main .causas');
  assert.equal(await page.locator('#main .causa[data-id="3001"] h3').textContent(), 'PEREZ PABLO');
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.waitForSelector('#main .causas');
  // la ficha: carátula sin "c/", también en las plantillas y al consultar a Claude; y guarda los cambios
  await abrir(page, '3001');
  assert.equal(await page.textContent('.panel h2'), 'PEREZ PABLO – DECLARATORIA DE HEREDEROS');
  await seccion(page, 'escritos');
  await page.selectOption('#tp_sel', 'aprobacion');
  assert.equal(await page.inputValue('#tp_cue'), 'En autos PEREZ PABLO – DECLARATORIA DE HEREDEROS, expediente 3001 de la 1° nominación.');
  await page.click('.ppie [data-act=claude]'); // el chat se abre encima, con la causa nombrada
  assert.equal(await page.inputValue('#chatTexto'), 'Sobre la causa 3001 (PEREZ PABLO): ');
  await page.fill('#chatTexto', '');
  await page.keyboard.press('Escape'); await page.waitForSelector('#chat', { state: 'hidden' });
  await seccion(page, 'notas');
  await page.fill('#c_notas', 'sin contraparte');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.equal(sql(`select demandado || '|' || notas from public.causas where expte='3001'`), '|sin contraparte');
  // se elimina como cualquier otra (las pruebas que siguen cuentan las causas)
  await abrir(page, '3001');
  await page.click('[data-act=del]');
  assert.match(await page.textContent('.confirm'), /¿Eliminar definitivamente PEREZ PABLO\?/);
  await page.click('[data-act=delyes]'); await toast(page, 'Causa eliminada'); await cerrado(page);
  assert.equal(sql(`select count(*) from public.causas where expte='3001'`), '0');
});

test('ficha: registrar movimientos actualiza la última acción', async () => {
  await abrir(page, '1002');
  await page.fill('#h_fecha', dia(-3)); await page.fill('#h_texto', 'Libramos oficio'); await page.click('[data-act=histadd]');
  await page.fill('#h_fecha', dia(-3)); await page.fill('#h_texto', 'Oficio diligenciado'); await page.keyboard.press('Enter');
  // a igual fecha, el anotado después queda arriba y es la última acción
  assert.match(await page.locator('.tl li:not(.tl-mes)').first().textContent(), /Oficio diligenciado/);
  await seccion(page, 'datos');
  await page.selectOption('#c_estado', '5. Martillero Designado');
  await seccion(page, 'datos');
  await page.selectOption('#c_ubicacion', 'Casillero');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.match(await fila(page, '1002').textContent(), /Oficio diligenciado/);
  assert.equal(sql(`select concat_ws('|', ultima, fecha, estado, ubicacion, jsonb_array_length(historial)) from public.causas where expte='1002'`),
    `Oficio diligenciado|${dia(-3)}|5. Martillero Designado|Casillero|2`);
  // la base firma cada movimiento nuevo con quien lo anotó, y la ficha lo muestra con su tipo
  assert.equal(sql(`select count(*) filter (where h->>'autor' = gestor.autor_de_prueba) from public.causas, jsonb_array_elements(historial) h where expte='1002'`.replace('gestor.autor_de_prueba', `(select coalesce(nullif(nombre, ''), email) from gestor.miembros where email = '${EMAIL}')`)), '2');
  await abrir(page, '1002');
  assert.match(await page.locator('.tl li:not(.tl-mes)').first().textContent(), /Escrito|Gestión/);
  assert.ok(await page.locator('.chips-h [data-fh=todo]').count());
  await page.click('.phead [data-act=close]'); await cerrado(page);
});

test('acción realizada desde la agenda: pasa a movimientos con su fecha de vencimiento', async () => {
  await page.click('#vAgenda');
  await page.locator('#main .agitem[data-id="1001"] [data-done]').click();
  await toast(page, 'Acción realizada');
  assert.equal(sql(`select proxima || '|' || coalesce(vence::text, '') || '|' || ultima || '|' || fecha || '|' || (historial -> -1 ->> 'hecha') from public.causas where expte='1001'`),
    `||Pedir embargo|${dia(-2)}|true`);
  await page.waitForFunction(() => !document.querySelector('#main .agitem[data-id="1001"] [data-done]'));
  await page.click('#vLista');
});

test('acción realizada antes de su vencimiento: queda con la fecha de hoy, no con una futura', async () => {
  await page.click('#vAgenda');
  await page.locator('#main .agitem[data-id="1004"] [data-done]').click(); // vence dentro de 3 días
  await toast(page, 'Acción realizada');
  await page.click('#vLista');
  assert.equal(sql(`select ultima || '|' || fecha || '|' || (historial -> -1 ->> 'fecha') from public.causas where expte='1004'`),
    `Enviar cédulas|${dia(0)}|${dia(0)}`);
});

test('liquidación: un botón de la ficha abre la planilla; totales, faltante de embargo y guardado', async () => {
  await abrir(page, '1002');
  assert.match(await page.textContent('#secLiq'), /Sin liquidación cargada/);
  await seccion(page, 'liq');
  await page.click('#secLiq [data-act=planilla]'); await page.waitForSelector('.panel.plan');
  assert.equal(await page.locator('.planilla tbody tr').count(), 6, 'arranca con los rubros de siempre');
  await page.fill('#pl_emb', '1.000'); // con punto de miles, como en el expediente
  await page.fill('#pl_m0', '400'); await page.fill('#pl_m4', '900');
  await page.click('[data-act=pagadd]');
  assert.equal(await enfocado(page), 'pl_o0', 'la orden de pago nueva queda lista para escribir su N°');
  await page.keyboard.type('4321');
  await page.fill('#pl_i0_0', '150');
  // se recalcula mientras se escribe
  assert.equal(await page.textContent('#pl_c0'), '$ 150'); assert.equal(await page.textContent('#pl_s0'), '$ 250');
  assert.equal(await page.textContent('#pl_t0'), '$ 150'); assert.equal(await page.textContent('#pl_tm'), '$ 1.300');
  const totales = await page.textContent('#pl_totales');
  assert.match(totales, /Total planilla\$ 1\.300/); assert.match(totales, /Cobrado por OP\$ 150/); assert.match(totales, /Saldo pendiente\$ 1\.150/);
  assert.match(totales, /Faltante: pedir ampliación de embargo\$ 300/);
  await page.click('[data-act=plsave]'); await toast(page, 'Planilla guardada');
  assert.equal(await page.locator('.panel.plan').count(), 1, 'la planilla sigue abierta para seguir cargando');
  assert.equal(sql(`select (liquidacion ->> 'embargo') || '|' || (liquidacion -> 'rubros' -> 0 ->> 'monto') || '|' || (liquidacion -> 'rubros' -> 0 ->> 'pagado') || '|' || jsonb_array_length(liquidacion -> 'rubros') from public.causas where expte='1002'`),
    '1000|400|150|6');
  assert.equal(sql(`select liquidacion -> 'pagos' -> 0 ->> 'op' || '|' || (liquidacion -> 'pagos' -> 0 -> 'imp' ->> ((liquidacion -> 'rubros' -> 0 ->> 'id'))) from public.causas where expte='1002'`), '4321|150');
  // en la ficha queda el resumen
  await page.click('.ppie [data-act=plvolver]'); await page.waitForSelector('#secLiq .cifras');
  const resumen = await page.textContent('#secLiq');
  assert.match(resumen, /Total\$ 1\.300/); assert.match(resumen, /Saldo\$ 1\.150/); assert.match(resumen, /1 orden de pago/);
  assert.match(resumen, /Faltante sobre el embargo: \$ 300/);
  assert.equal(await page.locator('#secLiq .sucio').count(), 0, 'no quedan cambios sin guardar');
  await page.click('.ppie [data-act=close]'); await cerrado(page);
});

test('planilla: celdas como en Excel, cambios sin guardar y descarga del .xlsx', async () => {
  await abrir(page, '1002');
  await seccion(page, 'liq');
  await page.click('#secLiq [data-act=planilla]'); await page.waitForSelector('.panel.plan');
  assert.equal(await page.inputValue('#pl_o0'), '4321'); assert.equal(await page.inputValue('#pl_m4'), '900');
  // Enter baja a la celda de abajo; al salir, el importe queda con miles y centavos
  await page.click('#pl_m1'); await page.keyboard.type('1234,5'); await page.keyboard.press('Enter');
  assert.equal(await enfocado(page), 'pl_m2');
  assert.equal(await page.inputValue('#pl_m1'), '1.234,50');
  assert.equal(await page.textContent('#pl_s1'), '$ 1.234,50');
  // una segunda orden de pago, imputada a Capital
  await page.click('[data-act=pagadd]'); await page.keyboard.type('5555'); await page.fill('#pl_i4_1', '200.000');
  assert.equal(await page.textContent('#pl_c4'), '$ 200.000'); assert.equal(await page.textContent('#pl_s4'), '-$ 199.100');
  // el Excel: rubros en filas desde la 8, las órdenes de pago desde la columna E, cobrado y saldo con fórmula y resultado
  const [descarga] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=plexcel]')]);
  assert.match(descarga.suggestedFilename(), /^liquidacion-1002-beta-bruno-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const partes = leerZip(await leer(descarga));
  for (const p of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml']) assert.ok(partes[p], 'falta ' + p);
  const hoja = partes['xl/worksheets/sheet1.xml'];
  assert.match(hoja, /OP N° 4321/); assert.match(hoja, /OP N° 5555/); assert.match(hoja, /AMB c\/ BETA BRUNO – PRENDARIO/);
  assert.match(hoja, /<c r="C12" s="7"><f>SUM\(E12:F12\)<\/f><v>200000<\/v><\/c>/, 'cobrado de Capital');
  assert.match(hoja, /<c r="D9" s="7"><f>B9-C9<\/f><v>1234.5<\/v><\/c>/, 'saldo de Intereses honorarios');
  assert.match(hoja, /<c r="B14" s="9"><f>SUM\(B8:B13\)<\/f><v>2534.5<\/v><\/c>/, 'total de la planilla');
  // volver sin guardar: la ficha avisa, y "Guardar cambios" guarda también la planilla
  await page.click('.ppie [data-act=plvolver]');
  assert.match(await page.textContent('#secLiq .sucio'), /cambios sin guardar/);
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.equal(sql(`select (liquidacion -> 'rubros' -> 1 ->> 'monto') || '|' || (liquidacion -> 'pagos' -> 1 ->> 'op') || '|' || (liquidacion -> 'rubros' -> 4 ->> 'pagado') from public.causas where expte='1002'`),
    '1234.5|5555|200000');
});

test('planilla: si Claude cambió la causa no se pisa, y guardarla igual conserva lo de Claude', async () => {
  await abrir(page, '1002');
  await seccion(page, 'liq');
  await page.click('#secLiq [data-act=planilla]'); await page.waitForSelector('.panel.plan');
  await page.fill('#pl_m5', '50.000');
  sql(`select gestor.movimiento('1002', 'Se libró oficio')`);
  await page.waitForSelector('#nota .nota', { timeout: 10000 });
  assert.equal(await page.inputValue('#pl_m5'), '50.000', 'el aviso no borra lo que estaba escribiendo');
  await page.click('[data-act=plsave]');
  await page.waitForSelector('#nota .nota.choque');
  assert.equal(sql(`select liquidacion -> 'rubros' -> 5 ->> 'monto' from public.causas where expte='1002'`), '0', 'no se guardó encima');
  await page.click('[data-act=choque-pisar]'); await toast(page, 'Planilla guardada');
  assert.equal(sql(`select (liquidacion -> 'rubros' -> 5 ->> 'monto') || '|' || ultima from public.causas where expte='1002'`), '50000|Se libró oficio');
  await page.click('.ppie [data-act=plvolver]');
  assert.match(await page.textContent('.tl'), /Se libró oficio/, 'la ficha ya muestra el movimiento de Claude');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.equal(sql(`select ultima from public.causas where expte='1002'`), 'Se libró oficio', 'guardar la ficha después tampoco lo borra');
});

test('ficha: se puede maximizar y restaurar', async () => {
  await abrir(page, '1002');
  assert.equal(await page.locator('.panel.max').count(), 0);
  await page.click('.panel [data-act=maxi]');
  assert.equal(await page.locator('.panel.max').count(), 1, 'la barra ocupa todo el ancho');
  await page.click('.panel [data-act=maxi]');
  assert.equal(await page.locator('.panel.max').count(), 0, 'vuelve al ancho normal');
  await page.click('.ppie [data-act=close]'); await cerrado(page);
});

test('demandados y títulos: ficha de contacto, WhatsApp y monto reclamado con interés simple', async () => {
  await abrir(page, '1001');
  await seccion(page, 'demandados');
  await page.click('[data-act=demadd]');
  await seccion(page, 'demandados');
  await page.fill('#d_nombre0', 'Ana Alfa'); await page.fill('#d_telefono0', '03534-123456'); await page.fill('#d_domicilio0', 'Bv. Colón 135');
  await page.click('.panel [data-act=demadd]'); // se guardan los campos al agregar otro
  assert.equal(await page.inputValue('#d_nombre0'), 'Ana Alfa');
  await seccion(page, 'demandados');
  await page.click('[data-act=demdel][data-i="1"]');
  assert.equal(await page.getAttribute('.tarjeta a.btn', 'href'), 'https://wa.me/5493534123456');
  await seccion(page, 'titulos');
  await page.click('[data-act=titadd][data-t=pagare]');
  await seccion(page, 'titulos');
  await page.fill('#t_monto0', '100000'); await page.fill('#t_vence0', dia(-60));
  await seccion(page, 'titulos');
  await page.click('[data-act=titadd][data-t=prenda]');
  await seccion(page, 'titulos');
  await page.fill('#t_monto1', '200000'); await page.fill('#t_vence1', dia(-30)); await page.fill('#t_vehiculo1', 'Ford Fiesta AA123BB');
  await page.waitForFunction(() => /320\.000/.test(document.querySelector('.panel .totals')?.textContent || ''), null, { timeout: 5000 });
  const t = await page.textContent('.panel .totals');
  assert.match(t, /Capital\$ 300\.000/); assert.match(t, /\$ 20\.000/); assert.match(t, /Total reclamado\$ 320\.000/);
  assert.equal(await page.locator('#t_vehiculo0').count(), 0, 'el pagaré no pide vehículo');
  await seccion(page, 'titulos');
  await page.selectOption('#t_tipo0', 'prenda');
  assert.equal(await page.locator('#t_vehiculo0').count(), 1, 'al pasar a prenda aparece el vehículo');
  await seccion(page, 'titulos');
  await page.selectOption('#t_tipo0', 'pagare');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.equal(sql(`select (select count(*) from jsonb_array_elements(demandados))::text || '|' || (demandados -> 0 ->> 'telefono') || '|' || (titulos -> 1 ->> 'vehiculo') || '|' || (titulos -> 0 ->> 'tipo') || '|' || (titulos -> 0 ->> 'vehiculo') from public.causas where expte='1001'`),
    '1|03534-123456|Ford Fiesta AA123BB|pagare|');
  // la función de Claude calcula lo mismo que la pantalla
  assert.equal(sql(`select (gestor.reclamado('1001') ->> 'total')::numeric`), '320000.00');
});

test('plantillas: se completan con los datos de la causa; alta, edición y baja', async () => {
  await abrir(page, '1002');
  await seccion(page, 'escritos');
  await page.selectOption('#tp_sel', 'aprobacion');
  assert.equal(await page.inputValue('#tp_cue'), 'En autos AMB c/ BETA BRUNO – PRENDARIO, expediente 1002 de la 2° nominación.');
  await page.keyboard.press('Escape'); await cerrado(page);
  await page.click('#btnTpl'); await page.waitForSelector('.panel');
  // Se abren plegadas: solo el título de cada una; al tocarlo se despliega el texto y se puede editar
  assert.equal(await page.locator('.panel .tplitem').count(), 2, 'la plantilla y el formulario de una nueva');
  assert.equal(await page.locator('.panel textarea:visible').count(), 0, 'plegadas, no se ve ningún texto');
  assert.equal(await page.locator('.panel .tplitem .acfila').first().getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('.panel .tplitem .acfila b').first().textContent(), 'Solicita aprobación');
  await page.click('[data-tp=ver][data-id="aprobacion"]');
  assert.match(await page.inputValue('#pc_aprobacion'), /^En autos \{\{caratula\}\}/, 'desplegada, muestra el texto para leerlo y editarlo');
  assert.equal(await page.locator('#pc_aprobacion').isVisible(), true);
  await page.fill('#pc_aprobacion', 'Texto a medio editar');
  await page.click('[data-tp=ver][data-id="aprobacion"]');
  assert.equal(await page.locator('#pc_aprobacion').isVisible(), false, 'se vuelve a plegar');
  await page.click('[data-tp=ver][data-id="aprobacion"]');
  assert.equal(await page.inputValue('#pc_aprobacion'), 'Texto a medio editar', 'plegar no pierde lo escrito sin guardar');
  await page.click('[data-tp=ver][data-id="aprobacion"]');
  await page.click('[data-tp=ver][data-id=""]');
  await page.fill('#pt_new', 'Pide embargo'); await page.fill('#pc_new', 'Solicito embargo contra {{demandado}}.');
  await page.click('[data-tp=save][data-id=""]'); await toast(page, 'Plantilla creada');
  const id = sql(`select id from public.plantillas where titulo='Pide embargo'`);
  await page.waitForSelector(`#pt_${id}`, { state: 'attached' });
  assert.equal(await page.locator(`#pt_${id}`).isVisible(), false, 'la creada aparece plegada, con su título');
  await page.click(`[data-tp=ver][data-id="${id}"]`);
  await page.fill(`#pc_${id}`, 'Solicito embargo sobre los haberes de {{demandado}}.');
  await page.click(`[data-tp=save][data-id="${id}"]`); await toast(page, 'Plantilla guardada');
  assert.match(sql(`select cuerpo from public.plantillas where id='${id}'`), /haberes/);
  await page.click(`[data-tp=del][data-id="${id}"]`); await page.click(`[data-tp=delyes][data-id="${id}"]`); await toast(page, 'Plantilla eliminada');
  assert.equal(sql(`select count(*) from public.plantillas`), '1');
  await page.keyboard.press('Escape'); await cerrado(page);
});

// ───────── Acuerdos: tres rubros, cada uno con sus cuotas ─────────
/** Como la app: el mismo día n meses después; si ese mes no lo tiene, su último día. */
const masMeses = (f, n) => {
  const [y, m, d] = f.split('-').map(Number), ult = new Date(y, m - 1 + n + 1, 0).getDate(), x = new Date(y, m - 1 + n, Math.min(d, ult));
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
};
const rubrosDe = (id) => sql(`select string_agg(c ->> 'rubro', ',' order by n) from public.acuerdos, jsonb_array_elements(cuotas) with ordinality e(c, n) where id='${id}'`);

test('acuerdos: tres rubros con sus cuotas; en la vista, solo el nombre de la causa hasta que se lo toca', async () => {
  await page.click('#vAcuerdos');
  assert.equal(await page.locator('#na_deudor').count(), 0, 'el formulario de un acuerdo nuevo empieza cerrado');
  await page.click('[data-ac=nuevo]');
  await page.fill('#na_deudor', 'ZETA ZOE'); await page.selectOption('#na_expte', '1002');
  // capital: 3 cuotas mensuales desde hace 6 días; abogado: 2 cada 15 días, con el importe escrito a la argentina
  await page.fill('#na_capital_n', '3'); await page.fill('#na_capital_monto', '50000'); await page.fill('#na_capital_fecha', dia(-6));
  await page.fill('#na_abogado_n', '2'); await page.fill('#na_abogado_monto', '30.000'); await page.fill('#na_abogado_fecha', dia(20));
  await page.selectOption('#na_abogado_cada', 'quincena');
  // un rubro a medio llenar no se guarda: dice qué falta, y lo escrito no se pierde
  await page.fill('#na_martillero_n', '1');
  await page.click('[data-ac=create]'); await toast(page, 'Indicá el monto de cada cuota de Honorarios martillero');
  assert.equal(sql(`select count(*) from public.acuerdos`), '0');
  assert.equal(await page.inputValue('#na_abogado_monto'), '30.000');
  await page.fill('#na_martillero_n', ''); // el rubro que no entra queda vacío
  await page.click('[data-ac=create]'); await toast(page, 'Acuerdo creado');
  const id = sql(`select id from public.acuerdos where deudor='ZETA ZOE'`);
  assert.equal(sql(`select expte || '|' || jsonb_array_length(cuotas) from public.acuerdos where id='${id}'`), '1002|5');
  assert.equal(rubrosDe(id), 'capital,capital,capital,abogado,abogado');
  assert.equal(sql(`select string_agg((c ->> 'monto') || ' ' || (c ->> 'vence'), ',' order by n) from public.acuerdos, jsonb_array_elements(cuotas) with ordinality e(c, n) where id='${id}'`),
    [`50000 ${dia(-6)}`, `50000 ${masMeses(dia(-6), 1)}`, `50000 ${masMeses(dia(-6), 2)}`, `30000 ${dia(20)}`, `30000 ${dia(35)}`].join(','));
  assert.equal(await page.locator('#na_deudor').count(), 0, 'creado, el formulario se cierra');

  // En la vista: una fila con el nombre de la causa. Recién creado queda desplegado; tocándolo se pliega.
  const fila = page.locator(`.acitem[data-acuerdo="${id}"]`);
  assert.equal(await fila.locator('.acnom b').textContent(), 'BETA BRUNO', 'se nombra por la causa, como en el listado');
  assert.equal(await fila.locator('.acfila').getAttribute('aria-expanded'), 'true');
  await fila.locator('.acfila').click();
  assert.equal(await fila.locator('.acdet').count(), 0, 'plegado, el desarrollo no se ve');
  assert.match(await fila.locator('.acnom .hint').textContent(), /Expte\. 1002 · 0 de 5 cuotas pagadas/);
  assert.match(await fila.locator('.acfila').textContent(), /1 por confirmar/);

  // La primera cuota de capital venció hace 6 días: el gestor pregunta, y dice de qué rubro es
  await page.waitForSelector('#avisos .aviso');
  assert.match(await page.textContent('#avisos'), /¿Pagó ZETA ZOE su cuota del acuerdo\?/);
  assert.match(await page.textContent('#avisos'), /Capital, intereses y gastos · cuota 1 de 3/);
  assert.equal(await page.textContent('#nAcuerdos'), '1 cuota para revisar', 'la insignia de Acuerdos cuenta las cuotas por confirmar');
  await page.click('#avisos [data-v=pagada]'); await toast(page, 'Cuota marcada como pagada');
  await page.waitForFunction(() => !document.querySelector('#avisos .aviso'));
  assert.equal(await page.isHidden('#nAcuerdos'), true);
  assert.equal(sql(`select (cuotas -> 0 ->> 'estado') || '|' || (cuotas -> 0 ->> 'rubro') from public.acuerdos where id='${id}'`), 'pagada|capital');

  // Desplegado: cada rubro con sus cuotas y sus cuentas
  await fila.locator('.acfila').click();
  assert.deepEqual(await fila.locator('.acrubcab b').allTextContents(), ['Capital, intereses y gastos', 'Honorarios martillero', 'Honorarios abogado']);
  assert.equal(await fila.locator('.acrub[data-rubro=capital] .cuota:not(.cab)').count(), 3);
  assert.match(await fila.locator('.acrub[data-rubro=capital] .acrubcab').textContent(), /1 de 3 pagadas · cobrado \$ 50\.000 de \$ 150\.000/);
  assert.match(await fila.locator('.acrub[data-rubro=martillero]').textContent(), /Sin cuotas cargadas/);
  assert.match(await fila.locator('.cifras').textContent(), /Total del acuerdo\$ 210\.000Cobrado\$ 50\.000Saldo\$ 160\.000/);
  assert.equal(await fila.locator('.acrub[data-rubro=abogado] [data-v=impaga]').count(), 0, '"No pagó" aparece recién cuando la cuota vence');

  // Corregir un monto, escrito como en el expediente
  await page.fill(`#cq_v_m_${id}_1`, '45.000'); await page.locator(`#cq_v_m_${id}_1`).blur(); await toast(page, 'Cuota actualizada');
  assert.equal(sql(`select cuotas -> 1 ->> 'monto' from public.acuerdos where id='${id}'`), '45000');

  // Cargar las cuotas del martillero después: quedan entre las de capital y las del abogado
  await fila.locator('.acrub[data-rubro=martillero] [data-ac=plan]').click();
  await page.fill(`#pq_v_${id}_martillero_n`, '2'); await page.fill(`#pq_v_${id}_martillero_monto`, '12.500'); await page.fill(`#pq_v_${id}_martillero_fecha`, dia(10));
  await fila.locator('[data-ac=planok]').click(); await toast(page, '2 cuotas cargadas en Honorarios martillero');
  assert.equal(rubrosDe(id), 'capital,capital,capital,martillero,martillero,abogado,abogado');
  assert.equal(sql(`select (cuotas -> 3 ->> 'monto') || '|' || (cuotas -> 4 ->> 'vence') from public.acuerdos where id='${id}'`), `12500|${masMeses(dia(10), 1)}`);
  assert.equal(await fila.locator(`#pq_v_${id}_martillero_n`).count(), 0, 'cargadas, el formulario se cierra');

  // "+ Cuota" sigue la frecuencia del rubro: el abogado paga cada 15 días
  await fila.locator('.acrub[data-rubro=abogado] [data-ac=addq]').click(); await toast(page, 'Cuota agregada');
  assert.equal(sql(`select (cuotas -> 7 ->> 'rubro') || '|' || (cuotas -> 7 ->> 'vence') || '|' || (cuotas -> 7 ->> 'monto') from public.acuerdos where id='${id}'`), `abogado|${dia(50)}|30000`);
  // y se quita con la cruz
  await fila.locator(`[data-ac=delq][data-i="7"]`).click(); await toast(page, 'Cuota quitada');
  assert.equal(sql(`select jsonb_array_length(cuotas) from public.acuerdos where id='${id}'`), '7');
  await page.click('#vLista');
});

test('acuerdos en la ficha: el de la causa se ve y se marca ahí; sin acuerdo, se carga sin perder lo que se estaba editando', async () => {
  const id = sql(`select id from public.acuerdos where deudor='ZETA ZOE'`);
  await abrir(page, '1002');
  await seccion(page, 'acuerdo');
  const sec = page.locator('#secAcuerdo');
  assert.deepEqual(await sec.locator('.acrubcab b').allTextContents(), ['Capital, intereses y gastos', 'Honorarios martillero', 'Honorarios abogado']);
  assert.equal(await sec.locator('[data-ac=abrir]').count(), 0, 'en la ficha no hace falta "Abrir la causa"');
  await sec.locator('.acrub[data-rubro=capital] .cuota:not(.cab) >> nth=1').locator('[data-v=pagada]').click(); await toast(page, 'Cuota marcada como pagada');
  assert.equal(sql(`select cuotas -> 1 ->> 'estado' from public.acuerdos where id='${id}'`), 'pagada');
  await page.waitForFunction(() => /2 de 3 pagadas/.test(document.querySelector('#secAcuerdo .acrub[data-rubro=capital]')?.textContent || ''));
  await page.keyboard.press('Escape'); await cerrado(page);

  // 1001 no tiene acuerdo: se carga desde la ficha, con el demandado como deudor
  const notasAntes = sql(`select notas from public.causas where expte='1001'`);
  await abrir(page, '1001');
  await seccion(page, 'notas');
  await page.fill('#c_notas', 'Nota todavía sin guardar');
  assert.match(await page.textContent('#secAcuerdo'), /Sin acuerdo cargado/);
  await seccion(page, 'acuerdo');
  await page.click('#secAcuerdo [data-ac=cargarf]');
  assert.equal(await page.inputValue('#naf_deudor'), 'ALFA ANA');
  await page.fill('#naf_capital_n', '2'); await page.fill('#naf_capital_monto', '100000'); await page.fill('#naf_capital_fecha', dia(30));
  // si mientras tanto llega un cambio de la base (redibuja), lo escrito queda
  sql(`select gestor.movimiento('1004', 'Otro movimiento mientras tanto')`);
  await page.waitForFunction(() => /Otro movimiento mientras tanto/.test(document.querySelector('#main .causa[data-id="1004"]')?.textContent || ''), null, { timeout: 10000 });
  // y también si se redibuja la ficha entera
  await page.click('.panel [data-act=maxi]'); await page.click('.panel [data-act=maxi]');
  assert.equal(await page.inputValue('#naf_capital_n'), '2');
  assert.equal(await page.inputValue('#naf_capital_monto'), '100.000');
  assert.equal(await page.inputValue('#naf_capital_fecha'), dia(30));
  await page.fill('#naf_martillero_n', '1'); await page.fill('#naf_martillero_monto', '80.000'); await page.fill('#naf_martillero_fecha', dia(30));
  await page.click('[data-ac=createf]'); await toast(page, 'Acuerdo creado');
  assert.equal(sql(`select deudor || '|' || expte || '|' || jsonb_array_length(cuotas) from public.acuerdos where expte='1001'`), 'ALFA ANA|1001|3');
  await seccion(page, 'acuerdo');
  await page.waitForSelector('#secAcuerdo .acrub[data-rubro=martillero] .cuota:not(.cab)');
  assert.equal(await page.inputValue('#c_notas'), 'Nota todavía sin guardar', 'cargar el acuerdo no borra lo que se estaba escribiendo en la ficha');
  assert.match(await page.textContent('#secAcuerdo'), /se guarda en el momento/);
  await page.keyboard.press('Escape'); await cerrado(page);
  assert.equal(sql(`select notas from public.causas where expte='1001'`), notasAntes, 'la ficha no se guardó: eso sigue siendo con "Guardar cambios"');
  assert.equal(sql(`select (cuotas -> 2 ->> 'rubro') || '|' || (cuotas -> 2 ->> 'monto') from public.acuerdos where expte='1001'`), 'martillero|80000');

  // En la vista, los dos acuerdos con el nombre de su causa
  await page.click('#vAcuerdos');
  assert.deepEqual(await page.locator('.acitem .acnom b').allTextContents(), ['ALFA ANA', 'BETA BRUNO']);
  // "Abrir la causa" lleva a la ficha, con el acuerdo
  const otro = sql(`select id from public.acuerdos where expte='1001'`);
  await page.locator(`.acitem[data-acuerdo="${otro}"] .acfila`).click();
  await page.locator(`.acitem[data-acuerdo="${otro}"] [data-ac=abrir]`).click();
  await seccion(page, 'acuerdo');
  await page.waitForSelector('#secAcuerdo .acrub');
  assert.match(await page.textContent('.panel h2'), /ALFA ANA/);
  await page.keyboard.press('Escape'); await cerrado(page);
  await page.click('#vLista');
});

test('acuerdos cargados antes de los rubros: sus cuotas son de capital y, al tocarlas, quedan con el rubro escrito', async () => {
  const cuotas = [dia(-30), dia(1)].map((vence) => ({ vence, monto: 628710, estado: 'pendiente', pago: '' }));
  const id = sql(`insert into public.acuerdos (deudor, cuotas) values ('ETA EVA', '${JSON.stringify(cuotas)}') returning id`);
  await page.click('#vAcuerdos');
  const fila = page.locator(`.acitem[data-acuerdo="${id}"]`);
  await fila.waitFor();
  assert.match(await fila.locator('.acnom').textContent(), /ETA EVA.*Sin causa vinculada · 0 de 2 cuotas pagadas/);
  await fila.locator('.acfila').click();
  assert.equal(await fila.locator('.acrub[data-rubro=capital] .cuota:not(.cab)').count(), 2);
  assert.equal(await fila.locator(`#cq_v_m_${id}_0`).inputValue(), '628.710');
  assert.match(await fila.locator('.acrub[data-rubro=martillero]').textContent(), /Sin cuotas cargadas/);
  assert.match(await page.textContent('#avisos'), /ETA EVA.*Capital, intereses y gastos · cuota 1 de 2/s);
  await fila.locator(`[data-ac=pay][data-i="0"][data-v=impaga]`).click(); await toast(page, 'Cuota marcada como no pagada');
  assert.equal(rubrosDe(id), 'capital,capital');
  assert.match(await fila.locator('.acfila').textContent(), /1 impaga/);
  // eliminar pide confirmación
  await fila.locator(`[data-ac=del][data-id="${id}"]`).click();
  await fila.locator(`[data-ac=delyes][data-id="${id}"]`).click(); await toast(page, 'Acuerdo eliminado');
  assert.equal(sql(`select count(*) from public.acuerdos where id='${id}'`), '0');
  await page.click('#vLista');
});

test('acuerdos: se busca por demandado; las cuotas por vencer no se avisan ni se muestran', async () => {
  const cuotas = (...ds) => JSON.stringify(ds.map((vence) => ({ rubro: 'capital', vence, monto: 90000, estado: 'pendiente', pago: '' })));
  sql(`insert into public.acuerdos (deudor, notas, cuotas) values ('KAPPA KARINA', 'paga en efectivo', '${cuotas(dia(0), dia(2))}')`);
  sql(`insert into public.acuerdos (deudor, cuotas) values ('LAMBDA LUIS', '${cuotas(dia(40))}')`);
  await page.click('#vLista');
  await page.click('#vAcuerdos');
  await page.waitForFunction(() => /KAPPA KARINA/.test(document.body.textContent) && /LAMBDA LUIS/.test(document.body.textContent), null, { timeout: 12000 });
  assert.equal(await page.locator('.proximos').count(), 0, 'sin bloque de cuotas por vencer');
  assert.equal(await page.locator('#avisos [data-ac=vervenc]').count(), 0, 'sin aviso de cuotas por vencer');
  assert.doesNotMatch(await page.locator('.acitem .acpills').allTextContents().then((t) => t.join('|')), /vence|hoy/, 'sin marca de por vencer en las filas');
  assert.doesNotMatch((await page.getAttribute('#nAcuerdos', 'title')) || '', /2 cuotas/, 'la insignia no cuenta las por vencer');

  // Buscar por demandado, por deudor o por expediente (sin importar mayúsculas ni tildes)
  const n0 = await page.locator('.acitem').count();
  assert.equal(await page.locator('#q').isVisible(), true, 'en Acuerdos hay buscador');
  assert.equal(await page.locator('#fEstado').isVisible(), false, 'pero no los filtros del listado');
  await page.fill('#q', 'beta bruno'); // el demandado de la causa 1002, a cuyo acuerdo se cargó como "ZETA ZOE"
  assert.equal(await page.locator('.acitem').count(), 1);
  assert.equal(await page.locator('.acitem .acnom b').textContent(), 'BETA BRUNO');
  assert.match(await page.textContent('#sub'), /1 de \d+ acuerdos/);
  await page.fill('#q', 'ZETA'); assert.equal(await page.locator('.acitem').count(), 1, 'por el nombre del deudor');
  await page.fill('#q', '1002'); assert.equal(await page.locator('.acitem').count(), 1, 'por el expediente');
  await page.fill('#q', 'kappá'); await page.waitForFunction(() => document.querySelectorAll('.acitem').length === 1).catch(() => {}); assert.equal(await page.locator('.acitem').count(), 1, 'sin importar tildes');
  await page.fill('#q', 'zzzz');
  assert.match(await page.textContent('#main'), /Ningún acuerdo coincide con la búsqueda/);
  await page.fill('#q', '');
  assert.equal(await page.locator('.acitem').count(), n0, 'sin búsqueda vuelven todos');
  sql(`delete from public.acuerdos where deudor in ('KAPPA KARINA', 'LAMBDA LUIS')`);
});

test('acuerdos en el celular: la lista plegada y el desarrollo entran en la pantalla, sin deslizar de costado', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#vAcuerdos');
  const id = sql(`select id from public.acuerdos where deudor='ZETA ZOE'`);
  const fila = page.locator(`.acitem[data-acuerdo="${id}"]`);
  if (await fila.locator('.acfila').getAttribute('aria-expanded') !== 'true') await fila.locator('.acfila').click();
  await fila.locator('.acdet').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'la página no se desliza de costado');
  const cortados = await page.evaluate(() => [...document.querySelectorAll('.acdet .cuota input, .acdet .cuota .btn')].filter((el) => el.getBoundingClientRect().right > window.innerWidth).length);
  assert.equal(cortados, 0, 'los campos y botones de cada cuota se ven enteros');
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.click('#vLista');
  await page.waitForSelector('#main .causas');
  // los acuerdos de prueba no siguen a las demás pruebas
  sql(`delete from public.acuerdos`);
});

test('lo que actualiza Claude aparece solo, sin recargar', async () => {
  sql(`select gestor.presentacion('1004', 'Solicita se libre oficio')`);
  await page.waitForFunction(() => /Solicita se libre oficio/.test(document.querySelector('#main .causa[data-id="1004"]')?.textContent || ''), null, { timeout: 10000 });
  assert.match(await fila(page, '1004').textContent(), /A despacho/);
});

test('si Claude cambia una causa que tengo abierta: aviso, y al guardar elijo qué hacer', async () => {
  await abrir(page, '2001');
  await seccion(page, 'notas');
  await page.fill('#c_notas', 'mi nota');
  sql(`select gestor.movimiento('2001', 'Cédula diligenciada', null, '1.1 Demanda')`);
  await page.waitForSelector('#nota .nota', { timeout: 10000 });
  assert.match(await page.textContent('#nota'), /Claude actualizó esta causa/);
  assert.equal(await page.inputValue('#c_notas'), 'mi nota', 'el aviso no borra lo que estaba escribiendo');
  // guardar con la versión vieja: no pisa
  await page.click('.ppie [data-act=save]');
  await page.waitForSelector('#nota .nota.choque');
  assert.match(await page.textContent('#nota'), /No se guardó: Claude modificó esta causa/);
  assert.equal(sql(`select notas || '|' || estado from public.causas where expte='2001'`), '|1.1 Demanda');
  // ver la versión actual descarta lo mío
  await page.click('[data-act=choque-ver]');
  assert.equal(await page.inputValue('#c_notas'), '');
  assert.equal(await page.inputValue('#c_estado'), '1.1 Demanda');
  assert.match(await page.textContent('.tl'), /Cédula diligenciada/);
  // segundo choque: guardar lo mío igual
  await seccion(page, 'notas');
  await page.fill('#c_notas', 'nota definitiva');
  sql(`select gestor.proxima('2001', 'Esperar plazo', '${dia(5)}')`);
  await page.waitForSelector('#nota .nota', { timeout: 10000 });
  await page.click('.ppie [data-act=save]');
  await page.waitForSelector('#nota .nota.choque');
  await page.click('[data-act=choque-pisar]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.equal(sql(`select notas || '|' || proxima from public.causas where expte='2001'`), 'nota definitiva|Notificar');
  assert.equal(sql(`select actualizado_por from public.causas where expte='2001'`), 'Emi');
});

test('si la causa abierta se elimina desde otro lado, se puede volver a crear', async () => {
  await abrir(page, '2001');
  sql(`delete from public.causas where expte='2001'`);
  await page.waitForFunction(() => /fue eliminada/.test(document.querySelector('#nota')?.textContent || ''), null, { timeout: 10000 });
  await seccion(page, 'notas');
  await page.fill('#c_notas', 'sobrevive');
  await page.click('.ppie [data-act=save]');
  await page.waitForSelector('#nota .nota.choque');
  await page.click('[data-act=choque-crear]'); await toast(page, 'Causa creada'); await cerrado(page);
  assert.equal(sql(`select notas from public.causas where expte='2001'`), 'sobrevive');
});

test('causa pendiente: se guarda el juzgado sin número, y el número queda en la misma causa, sin copias', async () => {
  sql(`begin; select set_config('gestor.autor', 'Semilla', true);
    insert into public.causas (expte, actor, demandado) values ('PEND-1', 'AMB', 'PEND UNO'), ('PEND-2', 'AMB', 'PEND DOS'); commit;`);
  await page.reload(); await page.waitForSelector('#main');
  const filas = () => sql(`select string_agg(expte || ':' || demandado || ':' || nom || ':' || notas, ',' order by demandado) from public.causas where demandado like 'PEND %'`);
  const guardar = async () => { await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page); };
  await abrir(page, 'PEND-1'); await seccion(page, 'datos'); await page.fill('#c_nom', '2'); await guardar();
  await abrir(page, 'PEND-1'); await seccion(page, 'datos'); await page.fill('#c_expte', '15000001'); await guardar();
  await abrir(page, 'PEND-2'); await seccion(page, 'datos'); await page.fill('#c_expte', '15000002'); await page.fill('#c_nom', '1'); await seccion(page, 'notas'); await page.fill('#c_notas', 'con el botón');
  await seccion(page, 'datos');
  await page.click('[data-act=asignar-expte]'); await toast(page, '15000002'); await cerrado(page);
  assert.equal(filas(), '15000002:PEND DOS:1:con el botón,15000001:PEND UNO:2:');
  sql(`delete from public.causas where demandado like 'PEND %'`);
  await page.reload(); await page.waitForSelector('#main');
});

test('eliminar causa pide confirmación', async () => {
  await abrir(page, '2001');
  await page.click('[data-act=del]');
  await page.waitForSelector('.confirm');
  await page.click('[data-act=delno]');
  assert.equal(await page.locator('.confirm').count(), 0);
  await page.click('[data-act=del]'); await page.click('[data-act=delyes]'); await toast(page, 'Causa eliminada'); await cerrado(page);
  assert.equal(sql(`select count(*) from public.causas where expte='2001'`), '0');
  assert.equal(sql(`select operacion || ':' || autor from gestor.cambios where tabla='causas' and clave='2001' order by id desc limit 1`), 'baja:Emi');
});

test('sin conexión con la base: avisa, no pierde lo escrito y se recupera sola', async () => {
  await caido(true);
  await page.waitForSelector('#franja .franja', { timeout: 10000 });
  assert.match(await page.textContent('#franja'), /Sin conexión/);
  await abrir(page, '1002');
  await seccion(page, 'notas');
  await page.fill('#c_notas', 'escrito sin red');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Sin conexión: no se guardó');
  assert.equal(await page.inputValue('#c_notas'), 'escrito sin red', 'la ficha sigue abierta con lo escrito');
  await caido(false);
  await page.waitForFunction(() => !document.querySelector('#franja .franja'), null, { timeout: 10000 });
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.equal(sql(`select notas from public.causas where expte='1002'`), 'escrito sin red');
});

test('sin internet: la app abre igual y muestra lo último guardado en el dispositivo', async () => {
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null || navigator.serviceWorker.ready.then(() => true), null, { timeout: 10000 });
  await page.reload(); await page.waitForSelector('#main .causas'); // ya controlada por el service worker
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('#main .causas', { timeout: 15000 });
  assert.match(await page.textContent('#franja'), /Sin conexión\. Estás viendo lo guardado en este dispositivo/);
  assert.match(await fila(page, '1002').textContent(), /BETA BRUNO/);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('h1')).fontFamily.includes('IBM Plex Sans')), true);
  await ctx.setOffline(false); // al volver la conexión se pone al día sola, sin tocar nada
  await page.waitForFunction(() => !document.querySelector('#franja .franja'), null, { timeout: 15000 });
  assert.match(await page.textContent('#sub'), /actualizado \d\d:\d\d/);
});

test('cambiar la contraseña desde el menú', async () => {
  await page.click('#btnCuenta'); await page.click('[data-m=clave]');
  await page.waitForSelector('#fClaveMenu');
  await page.fill('#n_clave', CLAVE + '-2'); await page.fill('#n_clave2', CLAVE + '-2');
  await page.click('#fClaveMenu button[type=submit]'); await toast(page, 'Contraseña guardada'); await cerrado(page);
  const { c, p } = await nuevoContexto({ nombre: 'otra-sesion' });
  await entrar(p, EMAIL, CLAVE);
  await p.waitForFunction(() => document.querySelector('#i_error')?.textContent.includes('incorrectos'));
  await p.fill('#i_clave', CLAVE + '-2'); await p.click('#fIngreso button[type=submit]');
  await p.waitForSelector('#main .causas');
  await c.close();
});

test('celular: tarjetas, filtros plegados y botón de nueva causa', async () => {
  const { c, p } = await nuevoContexto({ nombre: 'cel', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await entrar(p, EMAIL, CLAVE + '-2');
  await p.waitForSelector('#main .causas');
  await sinFiltro(p);
  assert.equal(await p.locator('#main .causa').count(), 3);
  assert.equal(await p.isVisible('#fabNew'), true, 'Nueva causa flota en el celular');
  assert.equal(await p.isVisible('#btnTpl'), true, 'Plantillas está entre las vistas');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'sin desplazamiento horizontal de la página');
  assert.equal(await p.isVisible('#fEstado'), false, 'sin filtros');
  assert.equal(await p.isVisible('#btnFiltros'), false, 'sin botón de filtros');
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#vistas')).position), 'fixed', 'las vistas son una barra fija abajo');
  await p.tap('#vLista');
  await p.tap('#main .causa[data-id="1002"] h3');
  await p.waitForSelector('.panel');
  assert.equal(await p.evaluate(() => { const s = document.querySelector('.panel'); return s.scrollWidth <= s.clientWidth; }), true, 'la ficha entra en el ancho');
  await seccion(p, 'liq');
  await p.tap('#secLiq [data-act=planilla]'); await p.waitForSelector('.panel.plan');
  assert.equal(await p.evaluate(() => { const s = document.querySelector('.panel'); return s.scrollWidth <= s.clientWidth; }), true, 'la planilla entra en el ancho');
  assert.equal(await p.evaluate(() => { const h = document.querySelector('#pl_hoja'); return h.scrollWidth > h.clientWidth; }), true, 'las columnas se deslizan dentro de la hoja');
  await p.tap('.ppie [data-act=plvolver]'); await p.waitForSelector('#secLiq');
  await p.tap('.ppie [data-act=close]');
  await p.tap('#fabNew'); await p.waitForSelector('.panel');
  assert.match(await p.textContent('.panel h2'), /Nueva causa/);
  await p.tap('.ppie [data-act=close]');
  await p.tap('#btnCuenta'); await p.waitForSelector('.menu');
  assert.equal(await p.isVisible('[data-m=exportar]'), true);
  await c.close();
});

test('botón SAC: en el iPhone abre Chrome; en la PC y desde Chrome, otra pestaña', async () => {
  const SAC = 'https://www.justiciacordoba.gob.ar/JusticiaCordoba/extranet.aspx';
  const cel = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const enlace = async (opciones) => {
    const { c, p } = await nuevoContexto(opciones);
    await p.goto(BASE); await p.waitForSelector('#fIngreso');
    const r = await p.$eval('#btnSac', (a) => [a.getAttribute('href'), a.getAttribute('target')]);
    await c.close();
    return r;
  };
  assert.deepEqual(await enlace({ nombre: 'sac-iphone', ...cel,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1' }),
  ['googlechromes://www.justiciacordoba.gob.ar/JusticiaCordoba/extranet.aspx', null]);
  assert.deepEqual(await enlace({ nombre: 'sac-chrome-iphone', ...cel,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/155.0.8059.37 Mobile/15E148 Safari/604.1' }),
  [SAC, '_blank']);
  assert.deepEqual(await enlace({ nombre: 'sac-pc' }), [SAC, '_blank']);
});

test('botón Planillas Judiciales: lleva al portal de planillas de cálculos judiciales, en otra pestaña', async () => {
  const PLANILLAS = 'https://www.justiciacordoba.gob.ar/planillacalculosjudiciales';
  const { c, p } = await nuevoContexto({ nombre: 'planillas-pc' });
  await p.goto(BASE); await p.waitForSelector('#fIngreso');
  assert.deepEqual(await p.$eval('#btnPlanillas', (a) => [a.textContent, a.getAttribute('href'), a.getAttribute('target')]), ['Planillas Judiciales', PLANILLAS, '_blank']);
  await c.close();
});

test('acceso a Cobranzas: al pie de la barra y en el menú de la cuenta; abre la app ya adentro', async () => {
  const COB = new URL('cobranzas/', BASE).href;
  const enlace = page.locator('.lateral .otra-app');
  // Barra entera: la "C" con el nombre.
  assert.deepEqual(await enlace.evaluate((a) => [a.href, a.target, a.getAttribute('aria-label')]), [COB, '_blank', 'Abrir la app de cobranzas']);
  assert.equal(await page.isVisible('.otra-app .otra-txt'), true);
  // Otra pestaña, con la misma sesión: no pide ingresar.
  const [otra] = await Promise.all([page.context().waitForEvent('page'), enlace.click()]);
  await otra.waitForSelector('#vApp:not([hidden])');
  assert.equal(otra.url(), COB);
  await otra.close();
  // Columna de íconos: solo la "C", con el nombre al pasar el mouse.
  await page.setViewportSize({ width: 900, height: 860 });
  assert.equal(await enlace.isVisible(), true);
  assert.equal(await page.isVisible('.otra-app .otra-txt'), false);
  assert.equal(await enlace.getAttribute('title'), 'Abrir la app de cobranzas');
  // Celular: sin barra lateral, queda en el menú; al seguirlo, el menú se cierra.
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await enlace.isVisible(), false);
  await page.click('#btnCuenta'); await page.waitForSelector('.menu');
  const op = page.locator('.menu a.op', { hasText: 'Abrir la app de cobranzas' });
  assert.deepEqual(await op.evaluate((a) => [a.href, a.target]), [COB, '_blank']);
  const [otra2] = await Promise.all([page.context().waitForEvent('page'), op.click()]);
  await otra2.waitForURL(COB); await otra2.close();
  await page.waitForSelector('#menu', { state: 'hidden' });
  await page.setViewportSize({ width: 1280, height: 860 });
});

test('con tiempo real el cambio de Claude llega al instante; si se corta, sigue con el respaldo', async () => {
  await tiempoReal(true);
  const { c, p } = await nuevoContexto({ nombre: 'vivo' });
  await entrar(p, EMAIL, CLAVE + '-2', '?sondeo=3000#vista=lista');
  await p.waitForSelector('#main .causas');
  await p.waitForSelector('#sub .vivo', { timeout: 10000 }); // "en vivo": con el canal abierto solo relee cada 5 minutos
  let t0 = Date.now();
  sql(`select gestor.movimiento('1002', 'Aviso por tiempo real')`);
  await p.waitForFunction(() => /Aviso por tiempo real/.test(document.querySelector('#main .causa[data-id="1002"]')?.textContent || ''), null, { timeout: 2500 });
  assert.ok(Date.now() - t0 < 2500, 'llegó por el aviso, no por el sondeo');
  // plantillas y acuerdos también avisan
  sql(`begin; select set_config('gestor.autor', 'Claude', true); update public.plantillas set titulo = 'Solicita aprobación (v2)' where id = 'aprobacion'; commit;`);
  await p.click('#btnTpl');
  await p.waitForFunction(() => document.querySelector('#pt_aprobacion')?.value === 'Solicita aprobación (v2)', null, { timeout: 2500 });
  await p.keyboard.press('Escape');
  // se corta el tiempo real: deja de decir "en vivo" y sigue al día releyendo
  await tiempoReal(false);
  await p.waitForFunction(() => !document.querySelector('#sub .vivo'), null, { timeout: 15000 });
  sql(`select gestor.movimiento('1002', 'Aviso por sondeo', '${dia(1)}')`);
  await p.waitForFunction(() => /Aviso por sondeo/.test(document.querySelector('#main .causa[data-id="1002"]')?.textContent || ''), null, { timeout: 12000 });
  await c.close();
});

// ───────── Chat con Claude y escritos para el SAC ─────────
// La función `chat` corre en local (stack.sh) contra un doble de la API de Claude que contesta
// lo que cada prueba le guiona (dev/claude-falso.mjs).
const FALSO = 'http://127.0.0.1:54340';
const guion = (pasos) => fetch(`${FALSO}/__guion`, { method: 'POST', body: JSON.stringify(pasos) });
const pedidosAClaude = async () => (await fetch(`${FALSO}/__pedidos`)).json();
const habil = () => sql(`select d::date from generate_series(gestor.hoy() + 1, gestor.hoy() + 7, '1 day') d where extract(isodow from d) < 6 limit 1`);
const respuestaDeClaude = (p, texto) => p.waitForFunction((t) => [...document.querySelectorAll('#charla .msj.claude')].some((m) => m.textContent.includes(t)), texto, { timeout: 15000 });

test('chat: Claude responde dentro de la app y lo que cambia se ve al toque', async () => {
  await fetch(`${FALSO}/__pedidos`, { method: 'DELETE' });
  await guion([
    { herramientas: [{ name: 'registrar_movimiento', input: { expte: '1002', texto: 'Decreto: autos (desde el chat)' } }] },
    { texto: 'Anotado en **Beta**.\n\nQuedó así:\n- uno\n- dos <img src=x onerror="window.__xss2=1">' },
  ]);
  await page.click('#btnChat'); await page.waitForSelector('#charla .bienvenida');
  await page.fill('#chatTexto', 'Anotá el decreto en Beta');
  await page.keyboard.press('Enter'); // en la computadora, Enter envía
  await respuestaDeClaude(page, 'Anotado en');
  assert.equal(await page.textContent('#charla .msj.yo'), 'Anotá el decreto en Beta', 'la fecha que agrega la función no se ve');
  assert.equal(await page.locator('#charla .msj.claude b').first().textContent(), 'Beta');
  assert.equal(await page.locator('#charla .msj.claude li').count(), 2);
  assert.equal(await page.locator('#charla img').count(), 0, 'lo que escribe Claude se muestra como texto');
  assert.equal(await page.evaluate(() => window.__xss2), undefined);
  assert.match(await page.textContent('#charla .hecho'), /Causa 1002: movimiento anotado/);
  assert.equal(sql(`select actualizado_por from public.causas where expte='1002'`), 'Claude');
  // queda guardada en el dispositivo: al cerrar y abrir sigue ahí
  await page.keyboard.press('Escape'); await page.waitForSelector('#chat', { state: 'hidden' });
  await page.click('#btnChat');
  assert.equal(await page.locator('#charla .msj.yo').count(), 1);
  await page.keyboard.press('Escape');
  // la ficha ya tiene el movimiento, sin recargar
  await abrir(page, '1002');
  await page.waitForFunction(() => /desde el chat/.test(document.querySelector('.tl')?.textContent || ''));
  await page.keyboard.press('Escape'); await cerrado(page);
  await page.click('#btnChat');
});

test('chat: un escrito para el SAC queda en borrador hasta tocar Agendar, con lo que corrija la persona', async () => {
  const dia = habil();
  sql(`select gestor.proxima('1001', 'Solicitar aprobación', gestor.hoy() + 1)`);
  await guion([
    { herramientas: [{ name: 'preparar_presentacion', input: { expte: '1001', fecha: dia, plantilla_id: 'aprobacion', dar_por_realizada: true } }] },
    { texto: 'Te dejé el escrito: revisalo y tocá Agendar.' },
  ]);
  await page.fill('#chatTexto', `Presentá la aprobación en Alfa el ${dia} y marcá la acción como realizada`);
  await page.click('#chatEnviar');
  const tarjeta = page.locator('#charla .agcard.borrador');
  await tarjeta.waitFor();
  assert.equal(sql(`select estado from public.agenda`), 'borrador', 'todavía no está agendado');
  assert.match(await tarjeta.textContent(), /Al presentarlo, dar por realizada la próxima acción: Solicitar aprobación/);
  assert.match(await tarjeta.locator('textarea').inputValue(), /En autos AMB c\/ ALFA ANA – EJECUTIVO, expediente 1001/);
  assert.match(await fila(page, '1001').textContent(), /Escrito sin confirmar/);
  await tarjeta.locator('textarea').fill('Texto corregido por Emi.');
  await tarjeta.locator('[data-ag=agendar]').click();
  await page.waitForSelector('#charla .agcard.pendiente');
  assert.equal(sql(`select estado || '|' || cuerpo || '|' || fecha || '|' || realizar || '|' || actualizado_por from public.agenda`),
    `pendiente|Texto corregido por Emi.|${dia}|Solicitar aprobación|Emi`);
  // la confirmación viaja con el próximo mensaje, para que Claude sepa qué pasó
  await guion([{ texto: 'Perfecto.' }]);
  await page.fill('#chatTexto', 'Gracias'); await page.click('#chatEnviar');
  await respuestaDeClaude(page, 'Perfecto.');
  const ultimo = (await pedidosAClaude()).at(-1).cuerpo.messages.at(-1).content[0].text;
  assert.match(ultimo, /\[Nota del gestor: Confirmaste y quedó agendado "Solicita aprobación \(v2\)" en la causa 1001 para el .+ \(con cambios tuyos en el texto\)\. No se presenta solo\.\]\nGracias$/);
  // en el listado y en la ficha
  await page.keyboard.press('Escape');
  assert.match(await fila(page, '1001').textContent(), /SAC \d{1,2}\/\d{1,2}/);
  await abrir(page, '1001');
  assert.match(await page.textContent('#agendaFicha'), /Agendado.*Agendado para el .+\. No se presenta solo: cuando quieras presentarlo, tocá “Presentar ahora”/);
  // la tarea del SAC lo presenta (acá, a mano): la ficha y el listado lo muestran solos
  sql(`update public.agenda set fecha = gestor.hoy()`);
  sql(`select gestor.agenda_presentada((select id from public.agenda))`);
  await page.waitForFunction(() => /Presentado en el SAC/.test(document.querySelector('#agendaFicha')?.textContent || ''), null, { timeout: 8000 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => /A despacho/.test(document.querySelector('#main .causa[data-id="1001"]')?.textContent || ''));
  assert.equal(sql(`select proxima from public.causas where expte='1001'`), '');
});

// «Ahora» abre la tarea de Claude que presenta en el SAC: en las pruebas se anota en vez de abrirse.
const TAREA = 'https://claude.ai/scheduled-task/trig_01AFgigkwo8pfvJccpFYUx3n';
const espiarPestañas = (p) => p.evaluate(() => {
  window.__pestañas = [];
  window.open = (url, destino, opciones) => {
    const w = { url, opciones, cerrada: false, opener: window, close() { this.cerrada = true; } };
    w.location = { set href(v) { w.url = v; } };
    window.__pestañas.push(w);
    return w;
  };
});
const pestañas = (p) => p.evaluate(() => window.__pestañas.map((w) => ({ url: w.url, cerrada: w.cerrada, aislada: w.opener === null || w.opciones === 'noopener' })));

test('escritos para el SAC: uno que no se pudo presentar se ve, se vuelve a pedir o se cancela', async () => {
  sql(`delete from public.agenda`);
  const id = sql(`insert into public.agenda (expte, titulo, cuerpo, fecha, estado) values ('1002', 'Acompaña cédula', 'Texto', gestor.hoy(), 'pendiente') returning id`);
  sql(`select gestor.agenda_fallida('${id}', 'La compu del estudio estaba apagada')`);
  await page.waitForFunction(() => /SAC: no se presentó/.test(document.querySelector('#main .causa[data-id="1002"]')?.textContent || ''), null, { timeout: 8000 });
  await abrir(page, '1002');
  assert.match(await page.textContent('#agendaFicha'), /La compu del estudio estaba apagada/);
  await espiarPestañas(page);
  await seccion(page, 'escritos');
  await page.click('#agendaFicha [data-ag=ahora]');
  await toast(page, 'Listo. En Claude tocá “Ejecutar ahora”');
  assert.equal(sql(`select estado || '|' || resultado || '|' || (ahora is not null) from public.agenda where id='${id}'`), 'pendiente||true');
  assert.deepEqual(await pestañas(page), [{ url: TAREA, cerrada: false, aislada: true }]);
  await seccion(page, 'escritos');
  await page.click('#agendaFicha [data-ag=cancelar]');
  await toast(page, 'Escrito cancelado');
  assert.equal(sql(`select estado from public.agenda where id='${id}'`), 'cancelado');
  assert.equal(await page.locator('#agendaFicha .agcard').count(), 0);
  await page.keyboard.press('Escape');
});

const borradorDeClaude = (expte, titulo, fecha) => sql(`begin; select set_config('gestor.autor', 'Claude', true);
  insert into public.agenda (expte, titulo, cuerpo, fecha, estado) values ('${expte}', '${titulo}', 'Texto de Claude', ${fecha}, 'borrador') returning id; commit;`)
  .split('\n').find((l) => /^[0-9a-f-]{36}$/.test(l));
const enFicha = (p, re) => p.waitForFunction((r) => new RegExp(r).test(document.querySelector('#agendaFicha')?.textContent || ''), re.source, { timeout: 8000 });

test('escritos para el SAC: «Ahora» deja el borrador listo, con lo que corrigió la persona, y abre la tarea en Claude', async () => {
  sql(`delete from public.agenda`);
  await espiarPestañas(page);
  const id = borradorDeClaude('1002', 'Designa martillero', `'${habil()}'`);
  await page.waitForFunction(() => /Escrito sin confirmar/.test(document.querySelector('#main .causa[data-id="1002"]')?.textContent || ''), null, { timeout: 8000 });
  await abrir(page, '1002');
  const tarjeta = page.locator('#agendaFicha .agcard.borrador');
  assert.match(await tarjeta.textContent(), /Con “Ahora” se abre la tarea de Claude: tocá “Ejecutar ahora”/);
  assert.match(await tarjeta.textContent(), /Con “Agendar” queda en la agenda para ese día, pero no se presenta solo/);
  assert.doesNotMatch(await tarjeta.textContent(), /10:15/);
  await tarjeta.locator('textarea').fill('Texto corregido por Emi.');
  await tarjeta.locator('.agfecha [data-ag=ahora]').click(); // al lado de la fecha
  await toast(page, 'Listo. En Claude tocá “Ejecutar ahora” y Claude lo presenta en el SAC');
  assert.equal(sql(`select estado || '|' || cuerpo || '|' || (fecha = gestor.hoy()) || '|' || (ahora is not null) || '|' || actualizado_por from public.agenda where id = '${id}'`),
    'pendiente|Texto corregido por Emi.|true|true|Emi', 'listo para presentar hoy, confirmado por la persona');
  assert.deepEqual(await pestañas(page), [{ url: TAREA, cerrada: false, aislada: true }], 'se abrió la tarea, sin acceso al gestor');
  await seccion(page, 'escritos');
  await page.waitForSelector('#agendaFicha .agcard.ahora');
  assert.match(await page.textContent('#agendaFicha'), /Listo para presentar.*Lo pediste a las \d\d:\d\d\. Si todavía no lo hiciste, abrí la tarea y tocá “Ejecutar ahora”/);
  assert.match(await fila(page, '1002').textContent(), /SAC: listo para presentar/);
  // si el navegador no abrió la pestaña, el botón de la tarjeta la abre
  await seccion(page, 'escritos');
  await page.click('#agendaFicha .agcard.ahora [data-ag=tarea]');
  assert.deepEqual((await pestañas(page)).at(-1), { url: TAREA, cerrada: false, aislada: true });
  // "Ejecutar ahora": la corrida lo toma y lo presenta (acá, a mano); la ficha lo va mostrando sola
  assert.equal(sql(`select id from gestor.agenda_tomar(true)`), id);
  await enFicha(page, /Presentándose.*Claude lo está presentando en el SAC/);
  assert.equal(await page.locator('#agendaFicha .agcard.presentando [data-ag]').count(), 0, 'lo que se está presentando ya no se cancela');
  sql(`select gestor.agenda_presentada('${id}', 'Presentado en el SAC a las 11:40')`);
  await enFicha(page, /Presentado en el SAC a las 11:40/);
  await page.keyboard.press('Escape'); await cerrado(page);
  assert.equal(sql(`select ubicacion || '|' || (historial -> -1 ->> 'texto') from public.causas where expte = '1002'`), 'A despacho|Designa martillero');
});

test('escritos para el SAC: «Agendar» no presenta solo; «Presentar ahora» lo deja listo; si no se pudo guardar, no abre nada', async () => {
  sql(`delete from public.agenda`);
  await espiarPestañas(page);
  const id = borradorDeClaude('1001', 'Solicita oficio', `'${habil()}'`);
  await page.waitForFunction(() => /Escrito sin confirmar/.test(document.querySelector('#main .causa[data-id="1001"]')?.textContent || ''), null, { timeout: 8000 });
  await abrir(page, '1001');
  await seccion(page, 'escritos');
  await page.click('#agendaFicha [data-ag=agendar]');
  await toast(page, 'Ese día tocá “Presentar ahora”');
  await seccion(page, 'escritos');
  await page.waitForSelector('#agendaFicha .agcard.pendiente:not(.ahora)');
  assert.match(await page.textContent('#agendaFicha'), /Agendado para el .+\. No se presenta solo: cuando quieras presentarlo, tocá “Presentar ahora”/);
  assert.equal(sql(`select estado || '|' || (ahora is null) from public.agenda where id = '${id}'`), 'pendiente|true');
  assert.deepEqual(await pestañas(page), [], 'agendar no abre la tarea');
  // sin conexión: no queda listo y la pestaña que se abrió se cierra
  await caido(true);
  await seccion(page, 'escritos');
  await page.click('#agendaFicha [data-ag=ahora]');
  await toast(page, 'Sin conexión');
  assert.deepEqual((await pestañas(page)).map((w) => w.cerrada), [true]);
  await caido(false);
  assert.equal(sql(`select estado || '|' || (ahora is null) from public.agenda where id = '${id}'`), 'pendiente|true');
  // ahora sí
  await seccion(page, 'escritos');
  await page.click('#agendaFicha [data-ag=ahora]');
  await toast(page, 'Listo. En Claude tocá');
  assert.equal(sql(`select estado || '|' || (ahora is not null) || '|' || (fecha = gestor.hoy()) from public.agenda where id = '${id}'`), 'pendiente|true|true');
  assert.deepEqual((await pestañas(page)).at(-1), { url: TAREA, cerrada: false, aislada: true });
  await seccion(page, 'escritos');
  await page.waitForSelector('#agendaFicha .agcard.ahora');
  await seccion(page, 'escritos');
  await page.click('#agendaFicha [data-ag=cancelar]');
  await toast(page, 'Escrito cancelado');
  assert.equal(sql(`select estado from public.agenda where id = '${id}'`), 'cancelado');
  await page.keyboard.press('Escape'); await cerrado(page);
});

test('escritos para el SAC: uno que se cortó mientras se presentaba se puede marcar como no presentado', async () => {
  sql(`delete from public.agenda`);
  const id = sql(`insert into public.agenda (expte, titulo, cuerpo, fecha, estado, ahora) values ('1002', 'Pide embargo', 'Texto', gestor.hoy(), 'pendiente', now()) returning id`);
  sql(`select id from gestor.agenda_tomar(true)`);
  await page.waitForFunction(() => /SAC: presentándose/.test(document.querySelector('#main .causa[data-id="1002"]')?.textContent || ''), null, { timeout: 8000 });
  await abrir(page, '1002');
  assert.match(await page.textContent('#agendaFicha'), /Claude lo está presentando en el SAC \(empezó a las \d\d:\d\d\)/);
  assert.equal(await page.locator('#agendaFicha [data-ag=nopresentado]').count(), 0, 'mientras está en curso, nada');
  // pasó media hora sin noticias de la corrida (sin el sello, que pondría la hora de ahora)
  execFileSync('psql', ['-X', '-q', '-h', '127.0.0.1', '-p', '54322', '-U', 'supabase_admin', '-d', 'postgres', '-c',
    `set session_replication_role = replica; update public.agenda set actualizado = now() - interval '40 minutes' where id = '${id}'`]);
  await enFicha(page, /no avisó cómo terminó\. Fijate en el SAC si quedó presentado/);
  await seccion(page, 'escritos');
  await page.click('#agendaFicha [data-ag=nopresentado]');
  await toast(page, 'Marcado como no presentado');
  assert.match(sql(`select estado || '|' || resultado from public.agenda where id = '${id}'`), /^error\|Se interrumpió mientras se presentaba \(empezó a las \d\d:\d\d\)\. Antes de volver a mandarlo, fijate en el SAC/);
  await seccion(page, 'escritos');
  await page.waitForSelector('#agendaFicha .agcard.error [data-ag=ahora]');
  await page.keyboard.press('Escape'); await cerrado(page);
  sql(`delete from public.agenda`);
});

// Las pruebas de las acciones cautelares cargan demandados y títulos en una causa y al final los dejan como estaban.
const guardarFicha = (expte) => sql(`select demandados::text || '§' || titulos::text from public.causas where expte = '${expte}'`).split('§');
const devolverFicha = (expte, [dem, tit]) => sql(`update public.causas set demandados = $j$${dem}$j$, titulos = $j$${tit}$j$ where expte = '${expte}'`);

test('acción cautelar: embargo de haberes con su oficio, de la ficha a la agenda, y el mismo PDF para la tarea del SAC', async () => {
  sql(`delete from public.agenda`);
  const antes = guardarFicha('1001');
  sql(`begin; select set_config('gestor.autor', 'Semilla', true);
    update public.causas set demandados = '[{"nombre":"Alfa Ana","dni":"28.555.111","telefono":"","domicilio":"San Juan 1520, Villa María, Córdoba","notas":""},{"nombre":"Garante Gómez","dni":"20-30123456-7","telefono":"","domicilio":"Rivadavia 300, Bell Ville, Córdoba","notas":""}]',
      titulos = '[{"tipo":"pagare","monto":1000000,"vence":"${dia(-30)}","descripcion":"Pagaré","vehiculo":""}]' where expte = '1001';
    commit;`);
  await page.reload(); await page.waitForSelector('#main .causas'); // con los datos recién cargados
  await abrir(page, '1001');
  await page.click('[data-act=cautelar]');
  await page.waitForSelector('.cautelar .opcion');
  assert.deepEqual(await page.locator('.cautelar .opcion b').allTextContents(), ['1. ¿Solicitar embargo de haberes?', '2. ¿Solicitar oficio de secuestro automotor?']);
  await page.click('[data-cau=elegir][data-tipo=embargo]');
  await page.waitForSelector('#cau_vista .of-hoja');
  // lo que sale de la causa, y el monto propuesto: capital + intereses al día (5% por 30 días)
  assert.equal(await page.inputValue('#cau_persona'), 'ALFA ANA');
  assert.equal(await page.inputValue('#cau_dni'), '28.555.111');
  assert.equal(await page.inputValue('#cau_monto'), '1.050.000');
  // falta lo que la causa no tiene: se marca en la hoja y no deja confirmar
  assert.match(await page.textContent('#cau_faltan'), /Falta completar: empleador, N° de cuenta judicial, CBU de la cuenta judicial/);
  assert.ok(await page.locator('#cau_vista .of-falta').count() >= 3);
  await page.click('[data-cau=confirmar]'); await toast(page, 'Falta completar');
  assert.equal(await page.locator('#cau_empleador.falta').count(), 1);
  assert.equal(sql(`select count(*) from public.agenda`), '0');
  // a la garante
  await page.selectOption('#cau_dem', '1');
  assert.equal(await page.inputValue('#cau_persona'), 'GARANTE GÓMEZ');
  assert.equal(await page.inputValue('#cau_dni'), '30.123.456', 'del CUIL sale el DNI');
  await page.fill('#cau_empleador', 'EMPRESA DE PRUEBA SRL');
  await page.fill('#cau_cuenta_judicial', '305/1234567');
  await page.fill('#cau_cbu', '12345');
  await page.click('[data-cau=confirmar]'); await toast(page, 'El CBU tiene que tener 22 números');
  await page.fill('#cau_cbu', '0200305251000001234567');
  assert.match(await page.textContent('#cau_faltan'), /Está todo/);
  const vista = (await page.textContent('#cau_vista')).replace(/\s+/g, ' ');
  for (const t of ['Sr. Titular Empresa EMPRESA DE PRUEBA SRL', '“ASOCIACION MUTUAL BELL C/ ALFA ANA - EJECUTIVO (Expte. Nº 1001)”', '1ra Nominación',
    'GARANTE GÓMEZ DNI 30.123.456', 'Un Millón Cincuenta Mil ($ 1.050.000)', 'cuenta judicial nº 305/1234567 CBU 0200305251000001234567']) assert.ok(vista.includes(t), `falta "${t}"`);
  assert.ok(!vista.includes('CUIT'), 'sin CUIT del empleador, esa línea no va');
  // el escrito se arma con los mismos datos
  assert.equal(await page.inputValue('#cau_tit'), 'Solicita embargo de haberes');
  assert.match(await page.inputValue('#cau_cue'), /percibe el demandado GARANTE GÓMEZ DNI 30\.123\.456 como dependiente de EMPRESA DE PRUEBA SRL, hasta cubrir la suma de pesos Un Millón Cincuenta Mil \(\$ 1\.050\.000\)/);
  // el PDF, como se va a adjuntar
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('[data-cau=pdf]')]);
  assert.equal(d1.suggestedFilename(), 'Oficio embargo de haberes - Expte 1001.pdf');
  const pdf = await leer(d1);
  assert.equal(pdf.subarray(0, 8).toString(), '%PDF-1.4');
  // confirmar: queda agendado para hoy (todavía sin «Ahora»), con el oficio adjunto
  await page.click('[data-cau=confirmar]');
  await toast(page, 'quedó en Escritos para el SAC con el oficio adjunto');
  await seccion(page, 'escritos');
  await page.waitForSelector('#agendaFicha .agcard.pendiente .adj');
  assert.match((await page.textContent('#agendaFicha')).replace(/\s+/g, ' '), /Solicita embargo de haberes ?Adjunto: Oficio embargo de haberes - Expte 1001\.pdf.*Va con el oficio adjunto/);
  const [id, estado, sinAhora, hoyEs] = sql(`select id || '|' || estado || '|' || (ahora is null) || '|' || (fecha = gestor.hoy()) from public.agenda`).split('|');
  assert.deepEqual([estado, sinAhora, hoyEs], ['pendiente', 'true', 'true']);
  // la tarea del SAC copia los renglones de la base a un archivo y arma exactamente el mismo PDF
  const dir = mkdtempSync(join(tmpdir(), 'cautelar-'));
  writeFileSync(join(dir, 'oficio-1.txt'), sql(`select linea from gestor.agenda_adjuntos('${id}') where n = 1`) + '\n');
  const r = spawnSync('node', [new URL('../oficio-pdf.mjs', import.meta.url).pathname, join(dir, 'oficio-1.txt'), join(dir, 'salida')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(readFileSync(join(dir, 'salida', 'Oficio embargo de haberes - Expte 1001.pdf')).equals(pdf), 'el PDF de la tarea es el mismo que se vio en la app');
  // "Ver PDF" en la tarjeta da el mismo archivo
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click('#agendaFicha [data-ag=oficio]')]);
  assert.ok((await leer(d2)).equals(pdf));
  // la próxima vez propone el empleador y la cuenta que se usaron, y avisa que ya hay uno
  await page.click('[data-act=cautelar]'); await page.click('[data-cau=elegir][data-tipo=embargo]');
  assert.equal(await page.inputValue('#cau_empleador'), 'EMPRESA DE PRUEBA SRL');
  assert.equal(await page.inputValue('#cau_cbu'), '0200305251000001234567');
  assert.match(await page.textContent('.cautelar'), /ya tiene “Solicita embargo de haberes” en Escritos para el SAC \(agendado\)/);
  await page.click('[data-cau=volver]'); await page.waitForSelector('#botonera');
  // "Presentar ahora" sigue el camino de siempre: lo toma la tarea y lo cierra
  await espiarPestañas(page);
  await seccion(page, 'escritos');
  await page.click('#agendaFicha [data-ag=ahora]');
  await toast(page, 'Listo. En Claude tocá');
  assert.equal(sql(`select id from gestor.agenda_tomar(true)`), id);
  assert.equal(sql(`select count(distinct n) from gestor.agenda_adjuntos('${id}')`), '1', 'un oficio adjunto');
  sql(`select gestor.agenda_presentada('${id}', 'Presentado en el SAC con el oficio adjunto')`);
  await enFicha(page, /Presentado en el SAC con el oficio adjunto/);
  await page.keyboard.press('Escape'); await cerrado(page);
  sql(`delete from public.agenda`);
  devolverFicha('1001', antes);
});

test('acción cautelar: secuestro con los datos de la prenda; sin enervar, la cláusula no va. Los modelos no son escritos', async () => {
  sql(`delete from public.agenda`);
  const antes = guardarFicha('1002');
  sql(`begin; select set_config('gestor.autor', 'Semilla', true);
    update public.causas set demandados = '[{"nombre":"Beta Bruno","dni":"23456789","telefono":"","domicilio":"Int. Matienzo 812, Leones, Córdoba","notas":""}]',
      titulos = '[{"tipo":"prenda","monto":15507800,"vence":"${dia(-90)}","descripcion":"Prenda","vehiculo":"FORD RANGER DC 4X4 XLT AT 3.2, dominio AA111BB, motor SA2SKJ000111, chasis 8AFAR23W5KJ000111"}]' where expte = '1002';
    insert into public.plantillas (id, titulo, cuerpo) values
      ('oficio-secuestro-automotor', $tx$${MODELOS['oficio-secuestro-automotor'].titulo}$tx$, $tx$${MODELOS['oficio-secuestro-automotor'].cuerpo}$tx$),
      ('solicita-secuestro-automotor', $tx$${MODELOS['solicita-secuestro-automotor'].titulo}$tx$, $tx$${MODELOS['solicita-secuestro-automotor'].cuerpo}$tx$);
    commit;`);
  await page.reload(); await page.waitForSelector('#main .causas');
  await abrir(page, '1002');
  // en "Escritos" no aparece el modelo de oficio; el escrito del secuestro lleva a armarlo completo
  const opciones = await page.locator('#tp_sel option').allTextContents();
  assert.ok(!opciones.includes('Oficio de secuestro automotor') && opciones.includes('Solicita secuestro de vehículo automotor'));
  await seccion(page, 'escritos');
  await page.selectOption('#tp_sel', 'solicita-secuestro-automotor');
  await page.click('.panel [data-act=cautelar][data-tipo=secuestro]');
  await page.waitForSelector('#cau_vista .of-hoja');
  assert.deepEqual(await Promise.all(['persona', 'dni', 'calle', 'numero', 'localidad', 'marca', 'modelo', 'dominio', 'motor', 'chasis'].map((k) => page.inputValue('#cau_' + k))),
    ['BETA BRUNO', '23.456.789', 'Int. Matienzo', '812', 'Leones', 'FORD', 'RANGER DC 4X4 XLT AT 3.2', 'AA111BB', 'SA2SKJ000111', '8AFAR23W5KJ000111']);
  assert.equal(await page.inputValue('#cau_monto'), '15.507.800', 'para enervar: el capital reclamado de la prenda');
  let vista = (await page.textContent('#cau_vista')).replace(/\s+/g, ' ');
  assert.ok(vista.includes('ASOCIACION MUTUAL BELL C/ BETA BRUNO – EJECUCIÓN PRENDARIA (Expte. Nº 1002”'));
  assert.ok(vista.includes('pudiendo el ejecutado enervar el secuestro abonando la suma de Pesos Quince Millones Quinientos Siete Mil Ochocientos ($15.507.800) con más intereses y costas.'));
  assert.ok(!/Sr\. Oficial de Justicia \S/.test(vista.replace('Sr. Oficial de Justicia S___', '')), 'sin sede, no hay renglón de sede');
  await page.uncheck('#cau_enervar');
  await page.waitForFunction(() => !document.querySelector('#cau_vista').textContent.includes('enervar'));
  vista = (await page.textContent('#cau_vista')).replace(/\s+/g, ' ');
  assert.ok(vista.includes('de propiedad del demandado BETA BRUNO DNI 23.456.789.'));
  await page.fill('#cau_sede_oficial', 'Sede Bell Ville');
  await page.waitForFunction(() => document.querySelector('#cau_vista .of-enc').textContent.includes('Sede Bell Ville'));
  assert.equal(await page.inputValue('#cau_tit'), 'Solicita secuestro de vehículo automotor');
  await page.click('[data-cau=confirmar]'); await toast(page, 'quedó en Escritos para el SAC');
  const [doc, datos] = sql(`select (adjuntos->0->>'doc') || '§' || (adjuntos->0->'datos')::text from public.agenda where expte = '1002'`).split('§');
  assert.ok(!doc.includes('enervar') && doc.includes('**SECUESTRAR**') && doc.includes('Sede Bell Ville'));
  assert.equal(JSON.parse(datos).enervar, false);
  await page.keyboard.press('Escape'); await cerrado(page);
  // en Plantillas, los modelos de oficio van aparte
  await page.click('#btnTpl'); await page.waitForSelector('.panel .tplgrupo');
  assert.match(await page.textContent('.panel'), /Modelos de oficio · Acción cautelar/);
  assert.equal(await page.locator('#pt_oficio-secuestro-automotor').count(), 1);
  await page.keyboard.press('Escape'); await cerrado(page);
  sql(`delete from public.agenda; delete from public.plantillas where id in ('oficio-secuestro-automotor', 'solicita-secuestro-automotor')`);
  devolverFicha('1002', antes);
  await page.waitForTimeout(2500); // que el sondeo traiga la causa como estaba
});

test('agenda: próximas acciones y escritos de todas las causas, por fecha; se abre la causa y se marca realizada', async () => {
  sql(`delete from public.agenda`);
  sql(`begin; select set_config('gestor.autor', 'Semilla', true);
    update public.causas set proxima = '', vence = null where proxima <> '';
    update public.causas set proxima = 'Pedir embargo', vence = '${dia(-2)}' where expte = '1001';
    update public.causas set proxima = 'Enviar cédulas', vence = '${dia(5)}' where expte = '1004';
    update public.causas set proxima = 'Ver archivo', vence = '${dia(1)}' where expte = '1003';
    update public.causas set proxima = 'Llamar al martillero', vence = null where expte = '1002';
    commit;`);
  sql(`insert into public.agenda (expte, titulo, cuerpo, fecha, estado) values ('1002', 'Solicita aprobación', 'Texto', gestor.hoy(), 'pendiente')`);
  await page.click('#vAgenda');
  try {
  await page.waitForFunction(() => document.querySelectorAll('#main .agitem').length === 4, null, { timeout: 8000 });
  assert.deepEqual(await page.locator('#main .agitem .fila-top .next').allTextContents(),
    ['Pedir embargo', 'Solicita aprobación', 'Enviar cédulas', 'Llamar al martillero'], 'en orden de fecha, sin las archivadas, lo que no tiene fecha al final');
  const grupos = await page.locator('#main .agdia h3 span:first-child').allTextContents();
  assert.equal(grupos.length, 4);
  assert.equal(grupos[0], 'Vencidas'); assert.match(grupos[1], /^Hoy · /); assert.equal(grupos[3], 'Sin fecha');
  assert.match(await page.locator('#main .agitem', { hasText: 'Solicita aprobación' }).textContent(), /SAC · Agendado/);
  assert.equal(await page.locator('#main .agitem', { hasText: 'Solicita aprobación' }).locator('[data-done]').count(), 0, 'los escritos se cierran solos al presentarse');
  assert.equal(await page.locator('#stats').isHidden(), true);
  // la insignia de Agenda cuenta lo que es para hoy o venció, en coral si algo venció
  assert.equal(await page.textContent('#nAgenda'), '2 para hoy o vencidas');
  assert.match(await page.getAttribute('#nAgenda', 'class'), /\burg\b/);
  // la búsqueda filtra la agenda, no la insignia
  await page.fill('#q', 'beta');
  await page.waitForFunction(() => document.querySelectorAll('#main .agitem').length === 2);
  assert.equal(await page.textContent('#nAgenda'), '2 para hoy o vencidas');
  await page.fill('#q', ''); await page.waitForFunction(() => document.querySelectorAll('#main .agitem').length === 4);
  // tocar una acción abre la ficha de su causa
  await page.locator('#main .agitem[data-id="1004"] .agcausa').click();
  await page.waitForSelector('.panel');
  await page.keyboard.press('Escape'); await cerrado(page);
  // y "Realizada" la pasa a movimientos, como en el listado
  await page.locator('#main .agitem[data-id="1001"] [data-done]').click();
  await toast(page, 'Acción realizada');
  await page.waitForFunction(() => document.querySelectorAll('#main .agitem').length === 3);
  assert.equal(sql(`select proxima || '|' || (historial -> -1 ->> 'texto') || '|' || (historial -> -1 ->> 'fecha') from public.causas where expte='1001'`), `|Pedir embargo|${dia(-2)}`);
  assert.equal(await page.textContent('#nAgenda'), '1 para hoy o vencida'); // queda el escrito de hoy, que no está vencido
  assert.doesNotMatch(await page.getAttribute('#nAgenda', 'class'), /\burg\b/);
  } finally {
    sql(`delete from public.agenda`);
    sql(`begin; select set_config('gestor.autor', 'Semilla', true); update public.causas set proxima = '', vence = null where expte in ('1002','1003','1004'); commit;`);
    await page.click('#vLista');
  }
});

test('chat: si falla, el mensaje no se pierde y se puede reintentar', async () => {
  await guion([{ error: { status: 529, type: 'overloaded_error', message: 'Overloaded' } }, { error: { status: 529, type: 'overloaded_error', message: 'Overloaded' } }, { texto: 'Ahora sí.' }]);
  await page.click('#btnChat');
  await page.fill('#chatTexto', 'Hola de nuevo'); await page.click('#chatEnviar');
  await page.waitForSelector('#charla .aviso-chat');
  assert.match(await page.textContent('#charla .aviso-chat'), /saturado/);
  assert.match(await page.locator('#charla .msj.yo').last().textContent(), /Hola de nuevo/);
  // para lo que el chat no puede, queda la app de Claude a mano
  await page.evaluate(() => { window.open = (u) => { window.__abierta = u; }; });
  await page.click('#charla [data-chat=claudeai]');
  assert.equal(new URL(await page.evaluate(() => window.__abierta)).searchParams.get('q'), 'Sobre el gestor de juicios: ');
  await page.click('#charla [data-chat=reintentar]');
  await respuestaDeClaude(page, 'Ahora sí.');
  assert.equal(await page.locator('#charla .aviso-chat').count(), 0);
  assert.equal(await page.locator('#charla .msj.yo', { hasText: 'Hola de nuevo' }).count(), 1, 'no queda repetido');
  await page.click('[data-chat=nueva]');
  await page.waitForSelector('#charla .bienvenida');
  await page.keyboard.press('Escape');
});

test('chat desde la ficha: se abre encima, con la causa nombrada, sin perder lo que se estaba editando', async () => {
  await abrir(page, '1002');
  await seccion(page, 'notas');
  await page.fill('#c_notas', 'nota sin guardar');
  await page.click('.ppie [data-act=claude]');
  await page.waitForSelector('#charla');
  assert.equal(await page.inputValue('#chatTexto'), 'Sobre la causa 1002 (AMB c/ BETA BRUNO): ');
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#c_notas'), 'nota sin guardar');
  await page.keyboard.press('Escape');
  await cerrado(page);
});

test('cheques: la ficha los muestra y los guarda como cheque', async () => {
  sql(`select gestor.agregar_titulo('1002', 'cheque', 250000, null, 'Cheque N° 123')`);
  await page.waitForTimeout(2500); // el sondeo trae el cambio
  await abrir(page, '1002');
  assert.equal(await page.inputValue('#t_tipo0'), 'cheque');
  await seccion(page, 'notas');
  await page.fill('#c_notas', 'guardado con un cheque');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados');
  assert.equal(sql(`select titulos -> 0 ->> 'tipo' from public.causas where expte='1002'`), 'cheque');
});

test('ubicación, estado, etiqueta cautelar y situación: se ven, se guardan, y archivar la manda al final del listado', async () => {
  const ESTADOS = ['0. Iniciamos', '1.1 Demanda', '1.2 Contestación', '2. No oposición de excepciones', '3. Sentencia', '4. Ejecución de Sentencia', '5. Martillero Designado'];
  sql(`begin; select set_config('gestor.autor', 'Semilla', true);
    update public.causas set ubicacion = 'A despacho', estado = '5. Martillero Designado', cautelar = 'Vehículo secuestrado', situacion = 'En trámite' where expte = '1002';
    update public.causas set ubicacion = 'Casillero', estado = '', cautelar = 'Sin Cautelar', situacion = 'En trámite' where expte = '1001';
    commit;`);
  await page.waitForFunction(() => /5\. Martillero Designado/.test(document.querySelector('#main .causa[data-id="1002"]')?.textContent || ''), null, { timeout: 8000 });
  await page.waitForFunction(() => !document.querySelector('#main .causa[data-id="1001"] .tag.etapa'), null, { timeout: 8000 });
  // en el listado: la ubicación en su columna; la etapa y la cautelar como etiquetas debajo de la carátula (sin cautelar, ninguna)
  assert.deepEqual(await fila(page, '1002').locator('.pill').allTextContents(), ['A despacho']);
  assert.deepEqual((await fila(page, '1002').locator('.tag').allTextContents()).slice(0, 2), ['5. Martillero Designado', 'Vehículo secuestrado']);
  assert.equal(await fila(page, '1002').getAttribute('data-ub'), 'A despacho');
  assert.ok(!(await fila(page, '1001').locator('.tag').allTextContents()).some((t) => /cautelar|trámite/i.test(t)));
  // la ficha: un desplegable por dato, con sus valores fijos
  await abrir(page, '1001');
  assert.deepEqual(await page.locator('#c_ubicacion option').allTextContents(), ['Casillero', 'A despacho']);
  assert.deepEqual(await page.locator('#c_estado option').allTextContents(), ['(sin estado)', ...ESTADOS]);
  assert.deepEqual(await page.locator('#c_cautelar option').allTextContents(), ['Sin Cautelar', 'Embargo de sueldo', 'Vehículo secuestrado']);
  assert.deepEqual(await page.locator('#c_situacion option').allTextContents(), ['En trámite', 'Acuerdo', 'Archivada']);
  assert.equal(await page.locator('.panel .chip').count(), 0, 'ya no hay etiquetas sueltas');
  await seccion(page, 'datos');
  await page.selectOption('#c_ubicacion', 'A despacho');
  await seccion(page, 'datos');
  await page.selectOption('#c_estado', '1.2 Contestación');
  await seccion(page, 'datos');
  await page.selectOption('#c_cautelar', 'Embargo de sueldo');
  await seccion(page, 'datos');
  await page.selectOption('#c_situacion', 'Archivada');
  await page.click('.ppie [data-act=save]'); await toast(page, 'Cambios guardados'); await cerrado(page);
  assert.equal(sql(`select concat_ws('|', ubicacion, estado, cautelar, situacion, actualizado_por) from public.causas where expte = '1001'`), 'A despacho|1.2 Contestación|Embargo de sueldo|Archivada|Emi');
  // archivada: sale del listado
  await page.waitForFunction(() => !document.querySelector('#main .causa[data-id="1001"]'), null, { timeout: 8000 });
  sql(`begin; select set_config('gestor.autor', 'Semilla', true); update public.causas set situacion = 'En trámite' where expte = '1001'; commit;`);
  await page.waitForFunction(() => !!document.querySelector('#main .causa[data-id="1001"]'), null, { timeout: 8000 });
});

test('pase a juicio: la causa nueva llega armada desde Cobranzas y, al crearla, el deudor queda En juicio', async () => {
  const id = sql(`begin; select set_config('gestor.autor', 'Semilla', true);
    insert into public.causas (expte, actor, demandado, tipo) values ('7002', 'AMB', 'OTRO DEMANDADO', 'EJECUTIVO');
    insert into public.deudores (nombre, dni, domicilio, socio, telefonos, operaciones, cuotas) values ('PRUEBA JUICIO PEREZ', '20123456', 'Bv. Colón 100', '777',
      '[{"numero":"3534111222","nota":""}]',
      '[{"id":"op1","tipo":"Ayuda económica con prenda","numero":"900123","fecha":"2024-03-15","cuotas":24,"importe":100000,"vehiculo":{"marca":"Fiat","modelo":"Cronos","anio":"2021","dominio":"AB123CD"}}]',
      '[{"id":"q22","op":"op1","n":22,"de":24,"vto":"${dia(-90)}","importe":100000},{"id":"q23","op":"op1","n":23,"de":24,"vto":"${dia(-60)}","importe":100000},{"id":"q24","op":"op1","n":24,"de":24,"vto":"${dia(-30)}","importe":100000}]')
    returning id; commit;`).split('\n').find((l) => /^[0-9a-f-]{36}$/.test(l));
  const dma = (iso) => iso.split('-').reverse().join('/');
  // El botón "Pasar a juicio" de Cobranzas abre el gestor con #desde-deudor=<id>.
  await page.goto('about:blank');
  await page.goto(BASE + '#desde-deudor=' + id);
  await page.waitForSelector('.panel #nota .nota');
  assert.match(await page.textContent('#nota'), /Viene de Cobranzas: PRUEBA JUICIO PEREZ\./);
  assert.match(await page.textContent('#nota'), /Se cargó un título con las cuotas vencidas e impagas\./);
  assert.equal(new URL(page.url()).hash, '', 'el enlace no queda en la dirección');
  assert.deepEqual(await Promise.all(['#c_actor', '#c_demandado', '#c_tipo', '#c_expte', '#c_estado'].map((s) => page.inputValue(s))), ['AMB', 'PRUEBA JUICIO PEREZ', 'PRENDARIO', '', '0. Iniciamos']);
  assert.deepEqual(await Promise.all(['#d_nombre0', '#d_dni0', '#d_telefono0', '#d_domicilio0', '#d_notas0'].map((s) => page.inputValue(s))), ['PRUEBA JUICIO PEREZ', '20123456', '3534111222', 'Bv. Colón 100', 'Socio N° 777']);
  assert.equal(await page.inputValue('#t_tipo0'), 'prenda');
  assert.equal(+(await page.inputValue('#t_monto0')), 300000);
  assert.equal(await page.inputValue('#t_vence0'), dia(-90));
  assert.equal(await page.inputValue('#t_descripcion0'), `Contrato de prenda N° 900123 del 15/03/2024. 24 cuotas de $ 100.000. Mora desde la cuota 22 (${dma(dia(-90))}): se reclaman las cuotas 22 a 24 de 24.`);
  assert.equal(await page.inputValue('#t_vehiculo0'), 'Fiat Cronos 2021, dominio AB123CD');
  assert.match(await page.textContent('.panel .tl'), /Inicio del juicio: pasó desde Cobranzas/);
  // Un expediente que ya es otra causa: ofrece vincularla en vez de crear otra.
  await seccion(page, 'datos');
  await page.fill('#c_expte', '7002');
  await page.click('.ppie [data-act=save]');
  await page.waitForSelector('#nota .nota.choque');
  assert.match(await page.textContent('#nota'), /El expediente 7002 ya es una causa del gestor: AMB c\/ OTRO DEMANDADO/);
  assert.equal(await page.isVisible('[data-act=pase-vincular]'), true);
  await page.click('[data-act=pase-revisar]');
  await page.waitForSelector('#nota .nota:not(.choque)');
  assert.equal(await enfocado(page), 'c_expte');
  // Con su número se crea, y el deudor pasa a juicio en la misma operación.
  await seccion(page, 'datos');
  await page.fill('#c_expte', '7001');
  await page.click('.ppie [data-act=save]');
  await toast(page, 'Causa creada: el deudor quedó en juicio en Cobranzas');
  await cerrado(page);
  assert.equal(sql(`select deudor || '|' || tipo || '|' || jsonb_array_length(titulos) || '|' || jsonb_array_length(demandados) from public.causas where expte = '7001'`), `${id}|PRENDARIO|1|1`);
  assert.equal(sql(`select estado || '|' || expte || '|' || actualizado_por from public.deudores where id = '${id}'`), 'En juicio|7001|Emi');
  // #causa=<expte> (la etiqueta "Juicio" de Cobranzas) abre la causa, que lleva de vuelta al deudor.
  await page.goto(BASE + '#causa=7001');
  await page.waitForSelector('.panel');
  assert.match(await page.textContent('.phead h2'), /PRUEBA JUICIO PEREZ/);
  assert.equal(await page.getAttribute('.phead a[href*="#deudor="]', 'href'), `cobranzas/#deudor=${id}`);
  await page.click('.ppie [data-act=close]'); await cerrado(page);
  // Si el deudor ya está en juicio, el enlace muestra su causa en vez de armar otra.
  await page.goto(BASE + '#desde-deudor=' + id);
  await page.waitForSelector('.panel');
  await toast(page, 'Ese deudor ya está en juicio: esta es su causa');
  assert.equal(await page.inputValue('#c_expte'), '7001');
  await page.click('.ppie [data-act=close]'); await cerrado(page);
  sql(`delete from public.causas where expte in ('7001', '7002'); delete from public.deudores where id = '${id}'`);
});

test('dentro de un marco de otra página la app no arranca', async () => {
  const { c, p } = await nuevoContexto({ nombre: 'marco' });
  // Una página de otro origen (otro puerto) que intenta montar el gestor adentro.
  const trampa = http.createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<iframe src="${BASE}" style="width:900px;height:600px"></iframe>`));
  await new Promise((ok) => trampa.listen(8081, '127.0.0.1', ok));
  try {
    await p.goto('http://127.0.0.1:8081/');
    const marco = p.frameLocator('iframe');
    await marco.locator('#ingresoCuerpo').getByText('no se abre dentro de otra página').waitFor({ timeout: 10000 });
    assert.equal(await marco.locator('#fIngreso').count(), 0);
  } finally { trampa.close(); await c.close(); }
});

test('una cuenta sin autorización no entra', async () => {
  const { error } = await servicio().auth.admin.createUser({ email: 'ajeno@test.local', password: 'Ajeno-12345678', email_confirm: true });
  assert.ifError(error);
  const { c, p } = await nuevoContexto({ nombre: 'ajeno' });
  await entrar(p, 'ajeno@test.local', 'Ajeno-12345678');
  await p.waitForFunction(() => /no está autorizada/.test(document.querySelector('#ingresoCuerpo')?.textContent || ''));
  assert.equal(await p.isVisible('#vApp'), false);
  assert.equal(await p.evaluate(() => localStorage.getItem('gj.cache')), null);
  await p.click('[data-ing=salir]'); await p.waitForSelector('#fIngreso');
  await c.close();
});

test('cerrar sesión borra del dispositivo la sesión y la copia de los datos', async () => {
  assert.ok(await page.evaluate(() => localStorage.getItem('gj.cache')));
  assert.ok(await page.evaluate(() => localStorage.getItem('gj.chat')), 'la conversación con Claude también estaba guardada');
  await page.click('#btnCuenta'); await page.click('[data-m=salir]');
  await page.waitForSelector('#fIngreso');
  assert.equal(await page.evaluate(() => localStorage.getItem('gj.cache')), null);
  assert.equal(await page.evaluate(() => localStorage.getItem('gestor.sesion')), null);
  assert.equal(await page.evaluate(() => localStorage.getItem('gj.chat')), null);
  assert.equal(await page.locator('#main .causa').count(), 0, 'no quedan causas en la página');
});

test('si se le quita el acceso a alguien que está usando la app, deja de ver los datos', async () => {
  await page.fill('#i_email', EMAIL); await page.fill('#i_clave', CLAVE + '-2'); await page.click('#fIngreso button[type=submit]');
  await page.waitForSelector('#vApp:not([hidden])');
  sql(`delete from gestor.miembros where email='${EMAIL}'`);
  await page.waitForFunction(() => /no está autorizada/.test(document.querySelector('#ingresoCuerpo')?.textContent || ''), null, { timeout: 10000 });
  assert.equal(await page.evaluate(() => localStorage.getItem('gj.cache')), null);
  assert.equal(await page.locator('#main .causa').count(), 0);
});

test('sin errores en la consola durante todo el recorrido', () => {
  assert.deepEqual(errores, []);
});

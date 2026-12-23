// «Prenda directa» del panel máster, en un navegador y con una cuenta «solo panel»: adjuntar y arrastrar, leer (la función
// `leer-documentos` real contra una API de Claude simulada), vista previa, OK, guardado en Solicitudes y PDF.
// Datos inventados. Requiere `dev/stack.sh up` y `node dev/serve.mjs`; la función de lectura la levanta la prueba.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { sql, limpiar, servicio, anon, env } from './helpers.mjs';
import { CASOS, CUIT } from './casos-bcra.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const STACK = process.env.STACK || '/home/claude/.stack';
const CORREO = 'directa@test.local', CLAVE = 'Master-prueba-2026';
const LECTURA = { titulo: { dominio: 'AB123CD', marca: 'MARCA UNO', tipo: 'SEDAN 4 PUERTAS', modelo: 'MODELO PRUEBA', anio: 2020, marca_motor: 'MARCA UNO', motor: 'MOT123456', marca_chasis: 'MARCA UNO', chasis: '8AB12345678901234', titular: 'PERSONA VERDE', titular_documento: null },
  dni: { apellido_nombre: 'PERSONA VERDE', numero: '11111111', nacimiento: '1980-03-04', nacionalidad: 'Argentina', cuil: CUIT.verde, domicilio: { calle: 'CALLE FALSA', numero: '123', piso: null, depto: null, localidad: 'Bell Ville', partido: null, provincia: 'Córdoba' } } };
let browser, claude, funcion;
const pedidosClaude = [];

before(async () => {
  limpiar();
  sql(`delete from public.solicitudes_credito; delete from public.agencias; delete from public.consultas_bcra; delete from gestor.masters;
       update public.ajustes_agencias set habilitado = true, tasas = '[]', tasa_mensual = 7, plazos = '{12,24}',
         gastos = '{"sellado":1.2,"arancel":0.1,"arancelMin":13000,"contratos":20000,"envio":0,"gestoria":0,"redondeo":null,"seguro":0.1,"administrativos":50,"cuotaSocial":200,"igr":3}';`);
  const { error } = await servicio().auth.admin.createUser({ email: CORREO, password: CLAVE, email_confirm: true });
  if (error && !/already/i.test(error.message)) throw new Error(error.message);
  sql(`select gestor.autorizar_master('${CORREO}', 'Master Directa', false)`);
  await fetch('http://127.0.0.1:54341/__casos', { method: 'POST', body: JSON.stringify(CASOS) });
  claude = createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { pedidosClaude.push(JSON.parse(b)); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(LECTURA) }] })); }); });
  await new Promise((ok) => claude.listen(54346, '127.0.0.1', ok));
  funcion = spawn(`${STACK}/deno/node_modules/.bin/deno`, ['run', '--allow-net', '--allow-env', new URL('../../supabase/functions/leer-documentos/index.ts', import.meta.url).pathname], {
    env: { ...process.env, SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_ANON_KEY: env.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_KEY, ANTHROPIC_API_KEY: 'prueba', ANTHROPIC_URL: 'http://127.0.0.1:54346', DENO_SERVE_ADDRESS: 'tcp:127.0.0.1:54336' }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:54336/', { method: 'OPTIONS' }); break; } catch { await new Promise((ok) => setTimeout(ok, 200)); } }
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
});
after(async () => { await browser?.close(); funcion?.kill(); claude?.close(); });

test('la lectura de archivos sueltos exige sesión del panel y solo PDF o JPG', async () => {
  const url = 'http://127.0.0.1:54321/functions/v1/leer-documentos';
  const pedir = (jwt, bytes, nombre = 'a.jpg') => { const f = new FormData(); f.append('archivo', new Blob([bytes], { type: 'image/jpeg' }), nombre); return fetch(url, { method: 'POST', headers: { apikey: env.ANON_KEY, ...(jwt ? { authorization: `Bearer ${jwt}` } : {}) }, body: f }); };
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  assert.equal((await pedir('', jpg)).status, 401);
  assert.ok([401, 403].includes((await pedir(env.ANON_KEY, jpg)).status));
  await servicio().auth.admin.createUser({ email: 'ajeno@test.local', password: CLAVE, email_confirm: true });
  const token = async (email) => (await anon().auth.signInWithPassword({ email, password: CLAVE })).data.session.access_token;
  assert.equal((await pedir(await token('ajeno@test.local'), jpg)).status, 403);
  const master = await token(CORREO);
  assert.equal((await pedir(master, new TextEncoder().encode('<html>no</html>'))).status, 415);
  // Demasiado grande: contesta 413 o corta la subida sin recibirla entera.
  assert.ok([413, 502, 0].includes((await pedir(master, new Uint8Array(15 * 1048576)).catch(() => ({ status: 0 }))).status));
  assert.equal(pedidosClaude.length, 0, 'ningún pedido rechazado llegó a la API');
  assert.equal((await pedir(master, jpg)).status, 200);
});

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

for (const [nombre, viewport] of [['pc', { width: 1280, height: 900 }], ['celular', { width: 390, height: 800 }]]) {
  test(`prenda directa de punta a punta (${nombre})`, async () => {
    sql('delete from public.solicitudes_credito');
    const c = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Cordoba', viewport, acceptDownloads: true });
    const p = await c.newPage();
    const errores = [], bajadas = [];
    p.on('pageerror', (e) => errores.push(e.message));
    p.on('download', (d) => bajadas.push(d.suggestedFilename()));
    await p.goto(BASE + 'agencias/master/');
    await p.fill('#i_email', CORREO); await p.fill('#i_clave', CLAVE); await p.click('#fIngreso button[type=submit]');
    await p.click('[data-tab="directo"]');
    await p.waitForSelector('[data-dircanasta="titulo"]');
    // El título se arrastra; el DNI entra por el botón (una foto, que se pasa a JPG).
    const dt = await p.evaluateHandle((b) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], 'titulo.pdf', { type: 'application/pdf' })); return d; }, PDF.toString('base64'));
    await p.dispatchEvent('[data-dircanasta="titulo"]', 'drop', { dataTransfer: dt });
    await p.waitForSelector('.dir-archivos');
    const foto = await p.screenshot();
    await p.setInputFiles('input[data-dirfile="dni"]:not([capture])', { name: 'dni.png', mimeType: 'image/png', buffer: foto });
    await p.waitForFunction(() => document.querySelectorAll('.dir-archivos li').length === 2);
    assert.match(await p.innerText('[data-dircanasta="dni"]'), /dni\.jpg/);
    assert.equal(await p.getAttribute('input[data-dirfile="dni"][capture]', 'capture'), 'environment');
    await p.click('[data-a="dr-leer"]');
    await p.waitForSelector('.ag-gen-leido');
    assert.equal(await p.inputValue('[data-k="ag.dir.c.cuit"]'), CUIT.verde);
    assert.equal(await p.inputValue('[data-k="ag.dir.v.motor"]'), 'MOT123456');
    assert.equal(await p.inputValue('[data-k="ag.dir.c.dom_cp"]'), '2550');
    // Sin lo manual no hay vista previa.
    await p.click('[data-a="dr-previa"]'); await p.waitForSelector('#dirErrores');
    await p.selectOption('[data-k="ag.dir.c.estado_civil"]', 'casado');
    await p.waitForSelector('[data-k="ag.dir.c.conyuge_nombre"]');
    for (const [k, v] of Object.entries({ 'c.celular': '3537123456', 'c.matrimonio_lugar': 'Bell Ville', 'c.matrimonio_fecha': '2010-05-06', 'c.conyuge_nombre': 'CONYUGE PRUEBA', 'c.conyuge_dni': '22222222', 'c.conyuge_nacimiento': '1982-01-02', 'c.conyuge_domicilio': 'CALLE FALSA 123', 'k.capital': '5.000.000', 'k.cuotas': '24', 'k.tasa': '6,5' })) await p.fill(`[data-k="ag.dir.${k}"]`, v);
    await p.waitForTimeout(300);
    await p.click('[data-a="dr-previa"]');
    await p.waitForSelector('#dirPrevia');
    const previa = await p.innerText('#dirPrevia');
    assert.match(previa, /BCRA: Verde/); assert.match(previa, /5\.000\.000/); assert.match(previa, /AB123CD/); assert.match(previa, /6,5 %/);
    assert.equal(await p.isDisabled('[data-a="dr-ok"]'), true, 'sin tildar la revisión no se puede dar el OK');
    assert.equal(sql('select count(*) from public.solicitudes_credito'), '0', 'la vista previa no guarda nada');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se desborda a lo ancho');
    await p.screenshot({ path: `/tmp/directa-previa-${nombre}.png`, fullPage: true });
    await p.check('[data-k="ag.dir.revisado"]'); await p.waitForSelector('[data-a="dr-ok"]:not([disabled])');
    await p.click('[data-a="dr-ok"]');
    await p.waitForSelector('#dirListo');
    assert.equal(sql(`select estado || ' ' || monto::bigint || ' ' || cuotas || ' ' || tasa::float || ' ' || jsonb_array_length(archivos) || ' ' || (datos->'vehiculo_titulo'->>'motor') || ' ' || resuelto_por from public.solicitudes_credito`), 'aprobada 5000000 24 6.5 2 MOT123456 Master Directa');
    assert.equal(await p.locator('[data-a="dr-bajar"]').count(), 5, 'Formulario 03, contratos, solicitud con recibo, hoja a continuación con anexo y asentimiento');
    await p.screenshot({ path: `/tmp/directa-listo-${nombre}.png`, fullPage: true });
    if (viewport.width > 720) {
      await p.click('[data-a="dr-bajar-todo"]'); await p.waitForTimeout(1500);
      assert.equal(bajadas.length, 5, bajadas.join(' | '));
    }
    // Desde Solicitudes la prenda sale con el vehículo, sin nada guardado en el dispositivo.
    await p.click('[data-tab="solicitudes"]'); await p.click('[data-carpeta="aprobadas"]'); await p.click('.bj-fila >> nth=0'); await p.waitForSelector('.ag-sol');
    await p.click('[data-a="ag-gen-abrir"]'); await p.waitForSelector('.ag-gen-panel');
    assert.equal(await p.inputValue('[data-k="ag.gen.p.vehiculo.chasis"]'), '8AB12345678901234');
    // Con el BCRA caído: se puede sacar los PDF sin guardar.
    await p.click('[data-tab="directo"]'); await p.click('[data-a="dr-limpiar"]'); await p.waitForSelector('[data-dircanasta="titulo"]');
    const llenar = { 'c.nombre': 'PERSONA CAIDA', 'c.cuit': CUIT.caido, 'c.dni': CUIT.caido.slice(2, 10), 'c.nacimiento': '1980-01-01', 'c.celular': '3537123456', 'c.dom_calle': 'CALLE', 'c.dom_numero': '1', 'c.dom_cp': '2550', 'c.dom_localidad': 'Bell Ville', 'v.dominio': 'AB123CD', 'v.marca': 'MARCA', 'k.capital': '1000000', 'k.cuotas': '12' };
    for (const [k, v] of Object.entries(llenar)) await p.fill(`[data-k="ag.dir.${k}"]`, v);
    await p.selectOption('[data-k="ag.dir.c.estado_civil"]', 'soltero'); await p.waitForTimeout(400);
    await p.click('[data-a="dr-previa"]'); await p.waitForSelector('#dirPrevia', { timeout: 60000 });
    assert.match(await p.innerText('#dirPrevia'), /No se pudo consultar el BCRA/);
    assert.equal(await p.locator('[data-a="dr-ok"]').count(), 0);
    await p.check('[data-k="ag.dir.revisado"]'); await p.waitForSelector('[data-a="dr-sin-guardar"]:not([disabled])');
    await p.click('[data-a="dr-sin-guardar"]'); await p.waitForSelector('#dirListo');
    assert.equal(await p.locator('[data-a="dr-bajar"]').count(), 4, 'soltero: Formulario 03, contratos, solicitud con recibo y hoja a continuación con anexo');
    assert.equal(sql('select count(*) from public.solicitudes_credito'), '1');
    assert.deepEqual(errores, []);
    await c.close();
  });
}

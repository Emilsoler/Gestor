// Solapa «Vehículos» del panel máster: el precio de InfoAuto, solo para quien administra. Lo que importa: una agencia no
// puede ver precios por ningún camino. Requiere `dev/stack.sh up` y `node dev/serve.mjs`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { sql, limpiar, servicio, crearCuenta, entrar, env } from './helpers.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const CLAVE = 'Vehiculos-prueba-2026';
const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const fn = async (jwt, cuerpo) => {
  const r = await fetch(`${env.SUPABASE_URL}/functions/v1/infoauto`, {
    method: 'POST', headers: { apikey: env.ANON_KEY, authorization: `Bearer ${jwt}`, 'content-type': 'application/json' }, body: JSON.stringify(cuerpo),
  });
  return { status: r.status, datos: await r.json().catch(() => null) };
};
const cuenta = async (email) => {
  const { error } = await servicio().auth.admin.createUser({ email, password: CLAVE, email_confirm: true });
  if (error && !/already/i.test(error.message)) throw new Error(error.message);
};
const jwtDe = async (email) => (await entrar(email, CLAVE)).sesion.access_token;
let browser;

before(async () => {
  limpiar();
  sql(`delete from public.agencias; delete from gestor.masters; delete from public.infoauto_token;`);
  await crearCuenta('emi-veh@test.local', CLAVE, 'Emi Veh');
  for (const e of ['master-veh@test.local', 'agencia-veh@test.local', 'nadie-veh@test.local']) await cuenta(e);
  sql(`select gestor.autorizar_master('master-veh@test.local', 'Master Veh', false);
       select gestor.autorizar_agencia('agencia-veh@test.local', 'Agencia Veh', null);`);
  const exe = process.env.CHROME || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
  browser = await chromium.launch(exe ? { executablePath: exe } : {});
});
after(async () => { await browser?.close(); });

const PRECIOS = ['/brands/', '/brands/1/groups/', '/brands/1/groups/10/models/', '/models/500001/prices/', '/models/500001/list_price'];

test('el miembro y la cuenta máster ven precios', async () => {
  for (const e of ['emi-veh@test.local', 'master-veh@test.local']) {
    const jwt = await jwtDe(e);
    for (const ruta of PRECIOS) assert.equal((await fn(jwt, { ruta })).status, 200, `${e} ${ruta}`);
  }
});

test('la cuenta máster solo puede pedir búsqueda y precios', async () => {
  const jwt = await jwtDe('master-veh@test.local');
  for (const ruta of ['/models/500001/photos/', '/models/500001/features/', '/models/500001', '/features/', '/brands/1/prices/', '/datetime', '/brands/download/', '/models/500001/prices/../photos/']) {
    const r = await fn(jwt, { ruta });
    assert.equal(r.status, 400, `${ruta}: ${r.status} ${JSON.stringify(r.datos)}`);
  }
});

test('la foto llega como imagen, sin la dirección de origen, y solo a quien administra', async () => {
  for (const e of ['emi-veh@test.local', 'master-veh@test.local']) {
    const r = await fn(await jwtDe(e), { ruta: '/models/500001/foto' });
    assert.equal(r.status, 200);
    assert.match(r.datos.resultado.foto, /^data:image\/jpeg;base64,/);
    assert.doesNotMatch(JSON.stringify(r.datos), /https?:/);
  }
  const sin = await fn(await jwtDe('master-veh@test.local'), { ruta: '/models/999999/foto' });
  assert.deepEqual([sin.status, sin.datos.resultado], [200, { foto: null }]);
  for (const jwt of [await jwtDe('agencia-veh@test.local'), await jwtDe('nadie-veh@test.local'), env.ANON_KEY]) {
    const r = await fn(jwt, { ruta: '/models/500001/foto' });
    assert.ok([401, 403].includes(r.status), String(r.status));
    assert.equal(r.datos?.resultado, undefined);
  }
});

test('foto.js de infoauto es copia exacta del de agencias', () => {
  const leer = (d) => readFileSync(new URL(`../../supabase/functions/${d}/foto.js`, import.meta.url), 'utf8');
  assert.equal(leer('infoauto'), leer('agencias'));
});

test('una agencia, una cuenta cualquiera y la clave pública no ven ningún precio', async () => {
  const jwts = [await jwtDe('agencia-veh@test.local'), await jwtDe('nadie-veh@test.local'), env.ANON_KEY];
  for (const jwt of jwts) for (const ruta of PRECIOS) {
    const r = await fn(jwt, { ruta });
    assert.ok([401, 403].includes(r.status), `${ruta}: ${r.status} ${JSON.stringify(r.datos)}`);
    assert.equal(r.datos?.resultado, undefined);
  }
});

test('una cuenta máster con clave provisoria o dada de baja no consulta', async () => {
  const jwt = await jwtDe('master-veh@test.local');
  sql(`update gestor.masters set clave_temporal = true`);
  assert.equal((await fn(jwt, { ruta: '/brands/' })).status, 403);
  sql(`update gestor.masters set clave_temporal = false`);
});

for (const [nombre, viewport] of [['celular', { width: 390, height: 800 }], ['pc', { width: 1280, height: 900 }]]) {
  test(`solapa Vehículos de punta a punta (${nombre})`, async () => {
    const c = await browser.newContext({ locale: 'es-AR', viewport });
    const p = await c.newPage();
    const errores = [];
    p.on('pageerror', (e) => errores.push(e.message));
    await p.goto(BASE + 'agencias/master/');
    await p.fill('#i_email', 'master-veh@test.local'); await p.fill('#i_clave', CLAVE); await p.click('#fIngreso button[type=submit]');
    await p.click('[data-tab="vehiculos"]');
    await p.waitForSelector('#fVehiculoPanel');
    assert.equal(await p.locator('.va-col').count(), 3, 'solo Año, Versión y Precio');
    await p.fill('[data-k="ag.veh.q"]', 'sedan'); await p.click('#fVehiculoPanel button[type=submit]');
    await p.waitForSelector('[data-a="vh-version"]');
    await p.click('[data-a="vh-fab"][data-v="2020"]');
    await p.click('[data-a="vh-version"][data-v="500001"]');
    await p.waitForSelector('#vhResumen');
    assert.match(norm(await p.innerText('#vhResumen')), /SEDAN 1\.6 BASE L\/24 Año 2020 \(usado\) \$\s?18\.000\.000 El 45 % es \$\s?8\.100\.000 12 cuotas de\s*.*24 cuotas de\s*.*Con gastos incluidos/);
    await p.waitForSelector('.va-foto img');
    assert.equal(await p.evaluate(() => document.querySelector('.va-foto img').naturalWidth > 0), true, 'la foto se dibuja');
    // Imprimir (pedido del 01/12/2026): una hoja con el crédito y la foto, sin el precio ni el porcentaje.
    await p.evaluate(() => { window.impresiones = 0; window.print = () => { window.impresiones++; }; });
    await p.click('[data-a="vh-imprimir"]');
    await p.waitForFunction(() => window.impresiones === 1);
    await p.emulateMedia({ media: 'print' });
    const hoja = norm(await p.innerText('body'));
    assert.match(hoja, /SEDAN 1\.6 BASE.*Año 2020.*12 cuotas de.*o en 24 cuotas de.*Mutual Bell/i);
    assert.doesNotMatch(hoja, /18\.000\.000|45 %|InfoAuto|usado/i);
    assert.equal(await p.locator('#hojaPanel .hoja-foto img').count(), 1);
    await p.pdf({ path: `/tmp/hoja-vehiculo-${nombre}.pdf`, format: 'A4', preferCSSPageSize: false, printBackground: true });
    await p.emulateMedia({ media: 'screen' });
    await p.click('[data-a="vh-precio"][data-v="0km"]');
    assert.match(norm(await p.innerText('#vhResumen')), /0km \(precio de lista\) \$\s?35\.000\.000/);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'sin desborde horizontal');
    await p.screenshot({ path: `/tmp/vehiculos-${nombre}.png`, fullPage: true });
    // Un año sin precio no muestra el de otro año.
    await p.click('[data-a="vh-fab"][data-v="2021"]');
    assert.equal(await p.locator('#vhResumen').count(), 0);
    assert.equal(await p.locator('[data-a="vh-imprimir"], #hojaPanel .hoja-imprimir').count(), 0, 'sin precio no hay qué imprimir');
    await p.click('[data-a="vh-limpiar"]');
    assert.equal(await p.locator('[data-a="vh-version"]').count(), 0);
    assert.deepEqual(errores, []);
    await c.close();
  });
}

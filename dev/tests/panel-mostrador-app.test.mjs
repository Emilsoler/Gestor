// Venta de mostrador y cotización rápida en el panel máster, en un navegador, con una cuenta «solo panel».
// Requiere `dev/stack.sh up` y `node dev/serve.mjs`. Con un Chrome del sistema: CHROME=/usr/bin/google-chrome.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { sql, limpiar, servicio } from './helpers.mjs';
import { CASOS, CUIT } from './casos-bcra.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const CORREO = 'maca-app@test.local', CLAVE = 'Master-prueba-2026';
const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
let browser;

before(async () => {
  limpiar();
  sql(`delete from public.solicitudes_credito; delete from public.cotizaciones_agencia; delete from public.agencias; delete from public.consultas_bcra; delete from gestor.masters;
       update public.ajustes_agencias set habilitado = true, pct_financiable = 40, redondeo = 50000, plazos = '{12,18,24,36}', tasas = '[]', anio_minimo = null, antiguedad_max = null,
         tasa_mensual = 7, monto_minimo = 0, monto_maximo = null, tope_diario = 300, contacto = '',
         gastos = '{"sellado":1.2,"arancel":0.1,"arancelMin":13000,"contratos":20000,"envio":0,"gestoria":0,"redondeo":null,"seguro":0.1,"administrativos":50,"cuotaSocial":200,"igr":3}';`);
  const { error } = await servicio().auth.admin.createUser({ email: CORREO, password: CLAVE, email_confirm: true });
  if (error && !/already/i.test(error.message)) throw new Error(error.message);
  sql(`select gestor.autorizar_master('${CORREO}', 'Maca App', false)`);
  await fetch('http://127.0.0.1:54341/__casos', { method: 'POST', body: JSON.stringify(CASOS) });
  const exe = process.env.CHROME || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
  browser = await chromium.launch(exe ? { executablePath: exe } : {});
});
after(async () => { await browser?.close(); });

for (const [nombre, viewport] of [['celular', { width: 390, height: 800 }], ['pc', { width: 1280, height: 900 }]]) {
  test(`mostrador de punta a punta y cotización rápida (${nombre})`, async () => {
    sql('delete from public.solicitudes_credito');
    const c = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Cordoba', viewport });
    const p = await c.newPage();
    const errores = [], pedidos = [];
    p.on('pageerror', (e) => errores.push(e.message));
    p.on('request', (r) => { const m = r.url().match(/\/rest\/v1\/([a-z_/]+)/); if (m) pedidos.push(m[1]); });
    await p.goto(BASE + 'agencias/master/');
    await p.fill('#i_email', CORREO); await p.fill('#i_clave', CLAVE); await p.click('#fIngreso button[type=submit]');
    // No queda el enlace «Ver como agencia»: «Nuevo crédito» ya es la pantalla de la agencia.
    await p.waitForSelector('[data-tab="nuevo"]');
    assert.doesNotMatch(await p.innerText('body'), /Ver como agencia/);
    // Una sola página: se deja una marca y tiene que seguir ahí después de recorrer las solapas (nada se recarga).
    await p.evaluate(() => { window.__misma = true; });
    const misma = async () => { assert.equal(await p.evaluate(() => window.__misma), true, 'no se recargó la página'); assert.match(p.url(), /agencias\/master\/$/); };
    const posicion = () => p.evaluate(() => { const r = document.querySelector('#tabs').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(); });
    await p.click('[data-tab="nuevo"]');
    const texto = async () => norm(await p.innerText('body'));

    // 1) BCRA, con la sesión del panel (sin volver a ingresar)
    await p.waitForSelector('#inCuit');
    await p.fill('#inCuit', CUIT.verde); await p.press('#inCuit', 'Enter');
    await p.waitForSelector('#btnOtroCliente');
    assert.match(await texto(), /PERSONA VERDE/);
    assert.doesNotMatch(await texto(), /Vista previa|Cuenta máster|Ver como agencia/);
    assert.equal(sql(`select count(*) from public.consultas_bcra`) > '0', true);
    await p.click('#btnContinuar');
    // 2) Vehículo y crédito, con los mismos controles de la agencia
    const elegir = async (id) => {
      await p.waitForFunction((id) => { const s = document.querySelector(id); return s && !s.disabled && s.options.length > 1; }, id);
      await p.selectOption(id, { index: 1 });
    };
    await p.waitForFunction(() => [...document.querySelectorAll('#selMarca option')].some((o) => o.textContent === 'MARCA UNO'));
    await p.selectOption('#selMarca', { label: 'MARCA UNO' });
    await p.waitForSelector('#selModelo:not([disabled])'); await p.selectOption('#selModelo', '10');
    await elegir('#selAnio');
    await p.waitForSelector('#inVersion:not([disabled])'); await p.click('#inVersion'); await p.press('#inVersion', 'Enter');
    await p.waitForSelector('#btnCotizar:not([disabled])'); await p.click('#btnCotizar');
    await p.waitForSelector('#condMutual');
    // Relación cuota-ingreso: opcional, verde hasta 45 % y roja si lo supera. Queda en rojo: abajo se aprueba igual.
    await p.click('#relCalc summary');
    await p.fill('#inIngresoCalc', '900000000');
    assert.equal(await p.locator('#resRelCalc .aviso.ok').count(), 1);
    await p.fill('#inIngresoCalc', '1000');
    assert.match(norm(await p.innerText('#resRelCalc')), /Relación Cuota-Ingreso/);
    assert.equal(await p.locator('#resRelCalc .aviso:not(.ok)').count(), 1);
    // El valor va al lado de la foto, sin «solo lo ves vos»; los gastos, desplegables y editables.
    assert.match(norm(await p.textContent('.vehiculo-datos #valorVehiculo')), /^Valor del vehículo \$/);
    assert.doesNotMatch(await texto(), /solo lo ves vos/i);
    assert.equal(await p.locator('#gastosMutual input').first().isVisible(), false);
    await p.click('#gastosMutual summary');
    assert.match(norm(await p.innerText('#gastosMutual')), /Sellado \$.*Arancel \$/i);
    for (const [k, v] of [['contratos', '20.000'], ['envio', '0'], ['gestoria', '27.000']]) assert.equal(await p.inputValue(`[data-gasto="${k}"]`), v);
    const conGestoria = norm(await p.textContent('#gastosMutual summary b'));
    await p.fill('[data-gasto="gestoria"]', '90.000'); await p.click('#btnGastosAplicar');
    assert.notEqual(norm(await p.textContent('#gastosMutual summary b')), conGestoria);
    assert.equal(await p.inputValue('[data-gasto="gestoria"]'), '90.000');
    await p.screenshot({ path: `/tmp/gastos-${nombre}.png`, fullPage: true });
    await p.fill('[data-gasto="gestoria"]', '27.000'); await p.click('#btnGastosAplicar');
    assert.equal(norm(await p.textContent('#gastosMutual summary b')), conGestoria);
    const usual = norm(await p.textContent('#resultado .cuota-grande:not(.no-imprimir)'));
    assert.equal(await p.locator('.mo-fuera').count(), 0);
    assert.match(await texto(), /Enviar al cliente por WhatsApp/i);
    assert.match(await texto(), /Imprimir/i);
    // Fuera de lo habitual: más monto que el máximo y otra tasa → avisa, no impide.
    await p.click('#mutOtros summary');
    await p.fill('#inMutMonto', '30000000'); await p.fill('#inMutTasa', '6.5'); await p.click('#btnMutAplicar');
    await p.waitForFunction(() => document.querySelectorAll('.mo-fuera').length === 2);
    assert.notEqual(norm(await p.textContent('#resultado .cuota-grande:not(.no-imprimir)')), usual);
    await p.evaluate(() => { window.__abierto = ''; window.open = (u) => { window.__abierto = u; return null; }; });
    await p.click('#btnWhatsapp');
    assert.match(decodeURIComponent(await p.evaluate(() => window.__abierto)), /30\.000\.000/);
    await p.click('#btnAvanzar');

    // Sin los pasos de ingresos ni de documentación
    await p.waitForSelector('#pasoDatos');
    assert.equal(await p.locator('#pasoIngresos, #chkConformidad, #btnEnviarSol').count(), 0);
    assert.match(await texto(), /3 · Datos del cliente/i);
    assert.doesNotMatch(await texto(), /3 · Ingresos|4 · Documentación|5 · Datos/i);
    // Aprobar sin datos: dice qué falta y no aprueba.
    await p.click('#btnAprobar');
    await p.waitForSelector('#erroresSol');
    assert.match(await texto(), /Antes de aprobar, falta/i);
    const poner = (k, v) => p.fill(`[data-campo="${k}"]`, v);
    assert.equal(await p.inputValue('[data-campo="nacionalidad"]'), 'Argentina');
    await poner('dni', '11111111'); await poner('nacimiento', '1980-05-10');
    await poner('dom_calle', 'San Martín'); await poner('dom_numero', '450'); await poner('dom_localidad', 'Bell Ville');
    assert.equal(await p.inputValue('[data-campo="dom_provincia"]'), 'Córdoba');
    assert.equal(await p.inputValue('[data-campo="dom_cp"]'), '2550');
    assert.equal(await p.inputValue('[data-campo="dom_departamento"]'), 'Unión');
    await p.click('[data-civil="casado"]');
    assert.equal(await p.locator('[data-campo="matrimonio_nupcias"], [data-asociado]').count(), 0);
    await p.click('[data-civil="soltero"]');
    await poner('celular', '3534123456');
    writeFileSync('/tmp/doc-mostrador.pdf', '%PDF-1.4\n% prueba\n%%EOF\n');
    await p.setInputFiles('input[type=file][data-slot="documentacion"]', '/tmp/doc-mostrador.pdf');
    await p.waitForSelector('.doc-lista li');
    // Recorrer las demás solapas no cambia de página, las solapas no se mueven y lo cargado del cliente sigue ahí.
    await p.evaluate(() => window.scrollTo(0, 0));
    const lugar = await posicion();
    for (const t of ['rapida', 'solicitudes', 'chats', 'parametros', 'agencias', 'cotizaciones', 'estadisticas']) {
      await p.click(`[data-tab="${t}"]`);
      assert.equal(await p.getAttribute(`[data-tab="${t}"]`, 'aria-selected'), 'true');
      assert.equal(await p.locator('#nuevo').isVisible(), false);
      assert.equal(await p.locator('#main').isVisible(), true);
      assert.equal(await posicion(), lugar, `las solapas no se mueven (${t})`);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `sin desborde horizontal (${t})`);
      await p.screenshot({ path: `/tmp/solapa-${t}-${nombre}.png`, fullPage: true });
      await misma();
    }
    await p.click('[data-tab="nuevo"]');
    assert.equal(await posicion(), lugar);
    assert.equal(await p.inputValue('[data-campo="dom_numero"]'), '450');
    assert.equal(await p.locator('.doc-lista li').count(), 1);
    assert.equal(await p.locator('#main').isVisible(), false);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sin desborde horizontal');
    await p.screenshot({ path: `/tmp/mostrador-${nombre}.png`, fullPage: true });
    await p.click('#btnAprobar');
    await p.waitForSelector('#btnAprobarSi');
    // Si algo cambia después, hay que confirmar de nuevo.
    await poner('dom_numero', '452');
    assert.equal(await p.locator('#btnAprobarSi').count(), 0);
    await p.click('#btnAprobar'); await p.waitForSelector('#btnAprobarSi');
    await p.screenshot({ path: `/tmp/mostrador-confirmar-${nombre}.png`, fullPage: true });
    // Un monto escrito sin tocar «Aplicar» no se aprueba a ciegas: se vuelve a mostrar para confirmar.
    await p.fill('#inMutMonto', '29000000');
    await p.click('#btnAprobarSi');
    await p.waitForSelector('#btnAprobar');
    assert.equal(sql(`select count(*) from public.solicitudes_credito`), '0');
    await p.click('#btnAprobar'); await p.waitForSelector('#btnAprobarSi');
    assert.match(await texto(), /¿Aprobar \$ ?29\.000\.000/);
    await p.fill('#inMutMonto', '30000000'); await p.click('#btnAprobarSi');
    await p.waitForSelector('#btnAprobar'); await p.click('#btnAprobar');
    await p.click('#btnAprobarSi');
    await p.waitForSelector('.ag-sol');
    await misma();
    const tarjeta = norm(await p.textContent('.ag-sol'));
    assert.match(tarjeta, /Mutual Bell/); assert.doesNotMatch(tarjeta, /mostrador/i); assert.equal(await p.getAttribute('.ag-sol .ag-sello', 'alt'), 'Aprobada'); assert.match(tarjeta, /Maca App/); assert.match(tarjeta, /30\.000\.000/);
    assert.match(tarjeta, /Venta en la Mutual: no se cargan ingresos/);
    assert.equal(sql(`select estado || ' ' || monto::bigint || ' ' || tasa::float || ' ' || jsonb_array_length(archivos) || ' ' || (datos->>'dni') from public.solicitudes_credito`), `aprobada 30000000 6.5 1 11111111`);
    await p.click('[data-tab="nuevo"]');
    assert.equal(await p.inputValue('#inCuit'), '');
    assert.equal(await p.locator('#pasoDatos').count(), 0);
    await p.click('[data-tab="solicitudes"]'); await p.click('[data-carpeta="aprobadas"]'); await p.click('.bj-fila >> nth=0');
    // De ahí salen la prenda y los contratos.
    await p.click('[data-a="ag-gen-abrir"][data-tipo="prenda"]');
    await p.waitForSelector('.ag-gen-panel');
    const [bajada] = await Promise.all([
      viewport.width > 720 ? p.waitForEvent('download') : Promise.resolve(null),
      viewport.width > 720 ? p.click('[data-a="ag-gen-pdf"]') : Promise.resolve(),
    ]);
    if (bajada) assert.match(bajada.suggestedFilename(), /\.pdf$|download/);
    // Lo cargado del vehículo en PRENDA aparece en CONTRATOS y al revés.
    await p.fill('[data-k="ag.gen.p.vehiculo.dominio"]', 'AB123CD');
    await p.click('[data-a="ag-gen-abrir"][data-tipo="contratos"]');
    await p.waitForSelector('[data-k="ag.gen.p.cuotas"]');
    assert.equal(await p.inputValue('[data-k="ag.gen.p.vehiculo.dominio"]'), 'AB123CD');
    await p.fill('[data-k="ag.gen.p.vehiculo.motor"]', 'MOTOR123');
    await p.click('[data-a="ag-gen-abrir"][data-tipo="prenda"]');
    await p.waitForFunction(() => !document.querySelector('[data-k="ag.gen.p.tna"]'));
    assert.equal(await p.inputValue('[data-k="ag.gen.p.vehiculo.motor"]'), 'MOTOR123');
    assert.doesNotMatch(await texto(), /Asociado a la Mutual|nupcias.*°|Nupcias \(/i);
    // Y sigue ahí después de volver a abrir el panel.
    await p.reload(); await p.click('[data-carpeta="aprobadas"]'); await p.click('.bj-fila >> nth=0'); await p.waitForSelector('.ag-sol');
    await p.click('[data-a="ag-gen-abrir"][data-tipo="contratos"]');
    await p.waitForSelector('.ag-gen-panel');
    assert.equal(await p.inputValue('[data-k="ag.gen.p.vehiculo.dominio"]'), 'AB123CD');
    assert.equal(await p.inputValue('[data-k="ag.gen.p.vehiculo.motor"]'), 'MOTOR123');
    await p.screenshot({ path: `/tmp/mostrador-aprobada-${nombre}.png`, fullPage: true });

    // Cotización rápida
    await p.click('[data-tab="rapida"]');
    await p.click('[data-a="mr-calcular"]');
    assert.match(norm(await p.textContent('#main')), /Escribí el capital/);
    await p.fill('[data-k="ag.rap.capital"]', '5.000.000');
    await p.click('[data-a="mr-calcular"]');
    await p.waitForSelector('#mrResultado');
    assert.match(norm(await p.textContent('#main details.ag-mas')), /Sellado.*\$.*Arancel del Registro.*\$/);
    assert.equal(await p.locator('[data-k^="ag.rap.g."]').count(), 3);
    assert.equal(await p.inputValue('[data-k="ag.rap.g.gestoria"]'), '27.000');
    await p.evaluate(() => { window.__abierto = ''; window.open = (u) => { window.__abierto = u; return null; }; });
    await p.evaluate(() => { window.impresiones = 0; window.print = () => { window.impresiones++; }; });
    await p.click('[data-a="mr-imprimir"]');
    await p.waitForFunction(() => window.impresiones === 1);
    await p.emulateMedia({ media: 'print' });
    assert.match((await p.innerText('body')).replace(/\s+/g, ' '), /Crédito de.*cuotas? de.*Mutual Bell/i);
    await p.pdf({ path: `/tmp/hoja-rapida-${nombre}.pdf`, format: 'A4', printBackground: true });
    await p.emulateMedia({ media: 'screen' });
    await p.click('[data-a="mr-whatsapp"]');
    const wa = decodeURIComponent(await p.evaluate(() => window.__abierto));
    assert.match(wa, /Monto del crédito: \$\s?5\.000\.000/); assert.match(wa, /36 cuotas de/); assert.doesNotMatch(wa, /Tasa|Total/i);
    await p.screenshot({ path: `/tmp/rapida-${nombre}.png`, fullPage: true });

    // El panel no pide nada de Cobranzas ni del gestor, ni deja copia en el dispositivo.
    assert.deepEqual(pedidos.filter((x) => /deudores|modelos_mensaje|ajustes_cobranzas|consultas_cheques|casos_refi|descuentos|causas|rpc\/mi_acceso/.test(x)), []);
    assert.equal(await p.evaluate(() => localStorage.getItem('cb.cache')), null);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sin desborde horizontal');
    // Al salir se recarga la página: no queda nada del cliente. Y la cuenta de la Mutual que entra por el cotizador va al panel.
    await p.click('[data-tab="nuevo"]');
    await p.evaluate(() => { window.__misma = true; });
    await p.click('#btnSalir');
    await p.waitForSelector('#fIngreso');
    assert.notEqual(await p.evaluate(() => window.__misma), true);
    assert.doesNotMatch(await p.content(), /PERSONA VERDE|11111111/);
    await p.goto(BASE + 'agencias/');
    await p.waitForSelector('#fIngreso');
    await p.fill('#fIngreso [name=email]', CORREO); await p.fill('#fIngreso [name=clave]', CLAVE); await p.click('#fIngreso button[type=submit]');
    await p.waitForURL(/agencias\/master\//);
    await p.waitForSelector('#fIngreso #i_email');
    await p.click('a:has-text("Entrar como agencia")');
    await p.waitForSelector('#fIngreso [name=email]');
    assert.match(p.url(), /agencias\/$/);
    await p.goto(BASE + 'agencias/master/nuevo.html');
    await p.waitForSelector('#fIngreso #i_email');
    await p.fill('#i_email', CORREO); await p.fill('#i_clave', CLAVE); await p.click('#fIngreso button[type=submit]');
    await p.waitForSelector('#tabs [data-tab]');
    // En el gestor y en Cobranzas, la misma sesión no entra.
    await p.goto(BASE + 'cobranzas/');
    await p.waitForFunction(() => /no está autorizada/i.test(document.body.innerText));
    await p.goto(BASE);
    await p.waitForFunction(() => /no está autorizada/i.test(document.body.innerText));
    assert.deepEqual(errores, []);
    await c.close();
  });
}

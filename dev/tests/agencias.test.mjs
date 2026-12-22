// Cotizador para agencias: la función `agencias` corriendo en local (dev/stack.sh up la levanta con Deno),
// contra la base local y un doble de InfoAuto (dev/infoauto-falso.mjs) con vehículos y precios inventados.
// Lo principal que se controla: que a una agencia NUNCA le llegue un precio ni un CODIA de InfoAuto
// (licencia "Agencias/Concesionarias"), y las reglas de la licencia en la base (tope de 30, aviso a InfoAuto).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sql, sqlFalla, limpiar, crearCuenta, entrar, env, servicio } from './helpers.mjs';
import { simularCredito as simInterno, GASTOS_DEFECTO, gastosDe } from '../../docs/cobranzas/vehiculos.js';
import { simularCredito, montoMaximo, tasaInterna, tasasDelCredito } from '../../supabase/functions/agencias/credito.js';

const FALSO = 'http://127.0.0.1:54343';
const FN = `${env.SUPABASE_URL}/functions/v1/agencias`;
const pedidos = async () => (await fetch(`${FALSO}/__pedidos`)).json();
const olvidar = () => fetch(`${FALSO}/__pedidos`, { method: 'DELETE' });
// Precios del doble (en pesos) y CODIA: nada de esto puede aparecer en una respuesta a una agencia.
const PROHIBIDO = ['35000000', '30000000', '25000000', '18000000', '20000000', '9000000', '3000000', '500001', '500002', '500009',
  '35000', '30000', '25000', '18000'];

async function pedir(jwt, cuerpo) {
  const r = await fetch(FN, {
    method: 'POST',
    headers: { apikey: env.ANON_KEY, 'content-type': 'application/json', origin: 'http://127.0.0.1:8080', ...(jwt ? { authorization: `Bearer ${jwt}` } : {}) },
    body: JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  return { status: r.status, datos: JSON.parse(texto), texto };
}
function sinFiltraciones(texto) {
  for (const p of PROHIBIDO) assert.ok(!new RegExp(`(?<![0-9])${p}(?![0-9])`).test(texto), `la respuesta no debe incluir ${p}: ${texto.slice(0, 300)}`);
  assert.ok(!/codia|valuaci|precio|price|infoauto/i.test(texto), `la respuesta no debe nombrar precios ni códigos: ${texto.slice(0, 300)}`);
}

async function cuentaAgencia(email, nombre, { informada = 'gestor.hoy()' } = {}) {
  const { error } = await servicio().auth.admin.createUser({ email, password: 'Agencia-123456', email_confirm: true });
  if (error) throw new Error(error.message);
  sql(`select gestor.autorizar_agencia('${email}', '${nombre}', ${informada})`);
  return (await entrar(email, 'Agencia-123456')).sesion.access_token;
}

let emi, agencia;
before(async () => {
  limpiar();
  sql(`delete from public.cotizaciones_agencia; delete from public.agencias; delete from public.infoauto_token;
       update public.ajustes_agencias set habilitado = false, antiguedad_max = null, tope_diario = 300, monto_maximo = null, monto_minimo = 0, redondeo = 50000, pct_financiable = 50, plazos = '{12,18,24,36}',
         tasas = '[]', anio_minimo = null, tasa_mensual = 7, gastos = '{"sellado":1.2,"arancel":0.1,"arancelMin":13000,"contratos":20000,"envio":20000,"gestoria":29000,"redondeo":null,"seguro":0.1,"administrativos":50,"cuotaSocial":200,"igr":3}';`);
  await crearCuenta('emi@test.local', 'Clave-de-prueba-2026', 'Emi');
  emi = (await entrar('emi@test.local', 'Clave-de-prueba-2026')).sesion.access_token;
  agencia = await cuentaAgencia('salon@test.local', 'Salón Uno');
});

test('las cuentas del cotizador son las del simulador interno', () => {
  const g = gastosDe(GASTOS_DEFECTO);
  for (let k = 0; k < 300; k++) {
    const capital = 100000 + Math.round(Math.random() * 40_000_000), cuotas = 1 + Math.floor(Math.random() * 120), tasa = Math.round(Math.random() * 1500) / 100;
    assert.deepEqual(simularCredito({ capital, cuotas, g, tasa }), simInterno({ capital, cuotas, g, tasa }));
  }
  // El máximo redondea hacia abajo y respeta mínimo y máximo.
  const a = { pct_financiable: 50, redondeo: 50000, monto_minimo: 0, monto_maximo: null };
  assert.equal(montoMaximo(35_000_000, a), 17_500_000);
  assert.equal(montoMaximo(25_123_456, a), 12_550_000);
  assert.equal(montoMaximo(25_123_456, { ...a, monto_maximo: 10_000_000 }), 10_000_000);
  assert.equal(montoMaximo(1_000_000, { ...a, monto_minimo: 600_000 }), 0);
  // La TIR de un préstamo sin gastos es su tasa.
  const i = 0.07, n = 24, cuota = 1_000_000 * i / (1 - (1 + i) ** -n);
  assert.ok(Math.abs(tasaInterna(1_000_000, cuota, n) - i) < 1e-9);
  const s = simularCredito({ capital: 5_000_000, cuotas: 24, g, tasa: 7 });
  const t = tasasDelCredito(s);
  assert.equal(t.tna, 84);
  assert.equal(t.tea, 125.22);
  assert.ok(t.cft > t.tea, 'el CFT incluye los gastos');
});

test('sin sesión o con una cuenta que no es de una agencia, no se cotiza', async () => {
  assert.equal((await pedir(null, { accion: 'yo' })).status, 401);
  assert.equal((await pedir('no-es-un-token', { accion: 'yo' })).status, 401);
  const { error } = await servicio().auth.admin.createUser({ email: 'intruso@test.local', password: 'Intruso-123456', email_confirm: true });
  assert.ifError(error);
  const intruso = (await entrar('intruso@test.local', 'Intruso-123456')).sesion.access_token;
  const r = await pedir(intruso, { accion: 'marcas' });
  assert.equal(r.status, 403);
  assert.equal(r.datos.error, 'sin_acceso');
});

test('la agencia no puede leer nada de la base: la API se la cierra la puerta del gestor', async () => {
  const c = await entrar('salon@test.local', 'Agencia-123456');
  for (const t of ['deudores', 'causas', 'agencias', 'ajustes_agencias', 'cotizaciones_agencia', 'infoauto_token']) {
    const { data, error } = await c.from(t).select('*');
    assert.ok(error, `${t}: tenía que fallar y devolvió ${JSON.stringify(data)}`);
  }
  const { error } = await c.rpc('agencia_sesion', { p_user: c.sesion.user.id });
  assert.ok(error);
});

test('clave temporal y cotizador deshabilitado', async () => {
  let r = await pedir(agencia, { accion: 'yo' });
  assert.equal(r.status, 200);
  assert.equal(r.datos.agencia, 'Salón Uno');
  assert.equal(r.datos.clave_temporal, true);
  assert.equal(r.datos.habilitado, false);
  r = await pedir(agencia, { accion: 'marcas' });
  assert.equal(r.status, 403);
  assert.equal(r.datos.error, 'clave_temporal');
  assert.equal((await pedir(agencia, { accion: 'clave_definida' })).status, 200);
  r = await pedir(agencia, { accion: 'marcas' });
  assert.equal(r.status, 403);
  assert.equal(r.datos.error, 'deshabilitado');
  // La Mutual sí puede probarlo deshabilitado, como vista previa.
  r = await pedir(emi, { accion: 'yo' });
  assert.equal(r.datos.miembro, true);
  assert.equal((await pedir(emi, { accion: 'marcas' })).status, 200);
});

test('elegir el auto: marcas, modelos (paginados), versiones y años, sin precios ni CODIA', async () => {
  sql('update public.ajustes_agencias set habilitado = true');
  await olvidar();
  let r = await pedir(agencia, { accion: 'marcas' });
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(r.datos.marcas.map((m) => m.nombre), ['MARCA DOS', 'MARCA UNO']);
  sinFiltraciones(r.texto);

  r = await pedir(agencia, { accion: 'modelos', marca: 2 });
  assert.equal(r.datos.modelos.length, 120, 'trae todas las páginas');
  assert.ok((await pedidos()).some((p) => p.includes('/brands/2/groups/') && p.includes('page=2')));

  r = await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 });
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(r.datos.versiones.map((v) => v.nombre), ['SEDAN 1.6 BASE L/24', 'SEDAN 2.0 FULL']);
  sinFiltraciones(r.texto);
  const ref = r.datos.versiones[0].ref;
  assert.match(ref, /^[A-Za-z0-9_-]{20,}$/);

  r = await pedir(agencia, { accion: 'anios', ref });
  assert.deepEqual(r.datos.anios, ['0km', '2026', '2024', '2020']);
  sinFiltraciones(r.texto);

  // Una referencia inventada o alterada no sirve.
  r = await pedir(agencia, { accion: 'anios', ref: '500001' });
  assert.equal(r.status, 400);
  r = await pedir(agencia, { accion: 'anios', ref: ref.slice(0, -2) + (ref.endsWith('A') ? 'BB' : 'AA') });
  assert.equal(r.status, 400);

  // Antigüedad máxima: con 5 años, el 2020 y el modelo viejo quedan afuera.
  sql('update public.ajustes_agencias set antiguedad_max = 5');
  r = await pedir(agencia, { accion: 'anios', ref });
  assert.deepEqual(r.datos.anios, ['0km', '2026', '2024']);
  r = await pedir(agencia, { accion: 'modelos', marca: 1 });
  assert.deepEqual(r.datos.modelos.map((m) => m.nombre), ['SEDAN']);
  sql('update public.ajustes_agencias set antiguedad_max = null');
});

test('cotizar: solo las condiciones del préstamo, y queda registrado sin el valor', async () => {
  sql('update public.ajustes_agencias set habilitado = true; delete from public.cotizaciones_agencia;');
  const ref = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones[0].ref;
  let r = await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 24, vehiculo: 'MARCA UNO SEDAN 1.6', cuit: '20-12345678-6' });
  assert.equal(r.status, 200, r.texto);
  sinFiltraciones(r.texto);
  const d = r.datos;
  assert.equal(d.maximo, 17_500_000); // 50% de 35.000.000, redondeado a $50.000
  assert.equal(d.monto, 17_500_000);
  const g = { ...gastosDe(GASTOS_DEFECTO), gestoria: 0 }, // la gestoría de los parámetros no llega a las agencias
    esperado = simInterno({ capital: 17_500_000, cuotas: 24, g, tasa: 7 });
  assert.equal(d.cuota, esperado.cuota);
  assert.equal(d.total, esperado.totalCredito);
  assert.deepEqual(d.opciones.map((o) => o.cuotas), [12, 18, 24, 36]);
  assert.deepEqual(Object.keys(d).sort(), ['anio', 'contacto', 'cuota', 'cuotas', 'financiable', 'gastos_otorgamiento', 'leyenda', 'maximo', 'monto', 'opciones', 'total'].sort(), 'sin TNA, TEA ni CFT');

  // Un monto menor se respeta; uno mayor se lleva al máximo.
  r = await pedir(agencia, { accion: 'cotizar', ref, anio: '2024', cuotas: 12, monto: 5_000_000 });
  assert.equal(r.datos.maximo, 12_500_000);
  assert.equal(r.datos.monto, 5_000_000);
  r = await pedir(agencia, { accion: 'cotizar', ref, anio: '2024', cuotas: 12, monto: 99_000_000 });
  assert.equal(r.datos.monto, 12_500_000);

  // Plazo fuera de los permitidos o año sin precio: no.
  assert.equal((await pedir(agencia, { accion: 'cotizar', ref, anio: '2024', cuotas: 48 })).status, 400);
  assert.equal((await pedir(agencia, { accion: 'cotizar', ref, anio: '2019', cuotas: 12 })).status, 400);

  const filas = JSON.parse(sql(`select json_agg(to_jsonb(c) order by id) from public.cotizaciones_agencia c`));
  assert.equal(filas.length, 3);
  assert.equal(filas[0].agencia, 'Salón Uno');
  assert.equal(filas[0].vehiculo, 'MARCA UNO SEDAN 1.6');
  assert.equal(filas[0].anio, '0km');
  assert.equal(filas[0].cuit, '20123456786', 'queda el CUIT consultado, solo dígitos');
  assert.equal(filas[1].cuit, '', 'sin CUIT (versión vieja de la app): queda vacío');
  for (const f of filas) for (const p of ['35000000', '25000000', '500001']) assert.ok(!JSON.stringify(f).includes(p));

  // La vista previa de la Mutual no se registra.
  await pedir(emi, { accion: 'cotizar', ref, anio: '2024', cuotas: 12 });
  assert.equal(sql('select count(*) from public.cotizaciones_agencia'), '3');
});

test('foto del vehículo: llega como imagen, sin la dirección de InfoAuto ni el CODIA', async () => {
  const vs = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones;
  let r = await pedir(agencia, { accion: 'foto', ref: vs[0].ref });
  assert.equal(r.status, 200, r.texto);
  assert.match(r.datos.foto, /^data:image\/jpeg;base64,\/9j\//);
  for (const p of ['500001', '127.0.0.1', 'fotos/']) assert.ok(!r.texto.includes(p), p);
  // Sin foto en la guía: null, sin error.
  r = await pedir(agencia, { accion: 'foto', ref: vs[1].ref });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.datos.foto, null);
  // Un CODIA suelto no sirve.
  assert.equal((await pedir(agencia, { accion: 'foto', ref: '500001' })).status, 400);
});

test('el token de InfoAuto se reutiliza: un solo login para muchas consultas', async () => {
  sql('delete from public.infoauto_token');
  await olvidar();
  for (let k = 0; k < 4; k++) await pedir(agencia, { accion: 'marcas' });
  assert.equal((await pedidos()).filter((p) => p.startsWith('/cars/auth/login')).length, 1);
});

test('tope diario de cotizaciones por agencia', async () => {
  sql('update public.ajustes_agencias set habilitado = true, tope_diario = 4; delete from public.cotizaciones_agencia;');
  const ref = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones[1].ref;
  for (let k = 0; k < 4; k++) assert.equal((await pedir(agencia, { accion: 'cotizar', ref, anio: '2022', cuotas: 12 })).status, 200);
  const r = await pedir(agencia, { accion: 'cotizar', ref, anio: '2022', cuotas: 12 });
  assert.equal(r.status, 429);
  assert.equal(r.datos.error, 'tope');
  sql('update public.ajustes_agencias set tope_diario = 300');
});

test('reglas de la licencia en la base: aviso a InfoAuto, tope de 30 y cuentas separadas', async () => {
  // Sin la fecha del aviso a InfoAuto no se activa.
  const { error } = await servicio().auth.admin.createUser({ email: 'sinaviso@test.local', password: 'Agencia-123456', email_confirm: true });
  assert.ifError(error);
  // Sin fecha de aviso a InfoAuto se puede activar (migración 0034: InfoAuto dijo que no hace falta avisarles).
  sql(`insert into public.agencias (nombre, email) values ('Sin aviso', 'sinaviso@x.local')`);
  assert.equal(sql(`select activa from public.agencias where email = 'sinaviso@x.local'`), 't');
  sql(`delete from public.agencias where email = 'sinaviso@x.local'`);
  assert.match(sqlFalla(`select gestor.autorizar_agencia('sinaviso@test.local', 'Sin aviso', gestor.hoy() + 3)`), /no puede ser futura/);
  // Una cuenta del gestor no puede ser agencia.
  assert.match(sqlFalla(`select gestor.autorizar_agencia('emi@test.local', 'Emi', gestor.hoy())`), /usuario del gestor/);
  // Tope de 30 activas (ya hay 1).
  sql(`insert into public.agencias (nombre, email, informada_infoauto) select 'A' || g, 'a' || g || '@x.local', gestor.hoy() from generate_series(2, 30) g`);
  assert.match(sqlFalla(`insert into public.agencias (nombre, email, informada_infoauto) values ('Treinta y uno', 'a31@x.local', gestor.hoy())`), /30 agencias activas/);
  sql(`insert into public.agencias (nombre, email, informada_infoauto, activa) values ('Pausada', 'a32@x.local', null, false)`);
  sql(`select gestor.pausar_agencia('a2@x.local')`);
  sql(`update public.agencias set activa = true, informada_infoauto = gestor.hoy() where email = 'a32@x.local'`);
  // Pausada, la agencia deja de poder cotizar en el acto.
  sql(`select gestor.pausar_agencia('salon@test.local')`);
  assert.equal((await pedir(agencia, { accion: 'yo' })).status, 403);
  sql(`delete from public.agencias where email like '%@x.local'`);
  sql(`select gestor.autorizar_agencia('salon@test.local', 'Salón Uno', gestor.hoy())`);
});

test('la Mutual administra desde la app: parámetros, agencias y cotizaciones; la agencia no', async () => {
  const c = await entrar('emi@test.local', 'Clave-de-prueba-2026');
  let r = await c.from('ajustes_agencias').update({ pct_financiable: 60 }).eq('id', 1).select();
  assert.ifError(r.error);
  assert.equal(+r.data[0].pct_financiable, 60);
  sql('update public.ajustes_agencias set pct_financiable = 50');
  r = await c.from('cotizaciones_agencia').select('*');
  assert.ifError(r.error);
  const { error } = await servicio().auth.admin.createUser({ email: 'salon2@test.local', password: 'Agencia-123456', email_confirm: true });
  assert.ifError(error);
  r = await c.rpc('alta_agencia', { p_email: 'salon2@test.local', p_nombre: 'Salón Dos', p_informada: sql('select gestor.hoy()') });
  assert.ifError(r.error);
  assert.equal(sql(`select actualizado_por from public.agencias where email = 'salon2@test.local'`), 'Emi');
  // Las cotizaciones no se modifican ni se inventan desde la API.
  r = await c.from('cotizaciones_agencia').insert({ agencia_id: crypto.randomUUID(), agencia: 'x', monto: 1, cuotas: 1, cuota: 1 });
  assert.ok(r.error);
});

// ───────────────────────── Segunda parte: tasas por modelo, BCRA y solicitudes ─────────────────────────
import { readFileSync } from 'node:fs';
import { tasaPara, anioMinimo } from '../../supabase/functions/agencias/credito.js';
import { CUIT, CASOS } from './casos-bcra.mjs';
const cargarCasosBCRA = () => fetch('http://127.0.0.1:54341/__casos', { method: 'POST', body: JSON.stringify(CASOS) });

const PARAMS_MUTUAL = `update public.ajustes_agencias set habilitado = true, pct_financiable = 40, anio_minimo = 2014, antiguedad_max = null,
  plazos = (select array_agg(g) from generate_series(1, 24) g), tope_diario = 300,
  tasas = '[{"desde":2021,"tasa":5},{"desde":2018,"tasa":6},{"desde":2014,"tasa":7}]',
  gastos = jsonb_set(jsonb_set(gastos, '{envio}', '0'), '{gestoria}', '0')`;

test('la copia del semáforo del BCRA es la misma que la de Cobranzas', () => {
  assert.equal(readFileSync(new URL('../../supabase/functions/agencias/bcra.ts', import.meta.url), 'utf8'),
    readFileSync(new URL('../../supabase/functions/bcra/bcra.ts', import.meta.url), 'utf8'));
});

test('tasa según el año del modelo y año mínimo', () => {
  const a = { tasa_mensual: 9, tasas: [{ desde: 2021, tasa: 5 }, { desde: 2018, tasa: 6 }, { desde: 2014, tasa: 7 }] };
  assert.equal(tasaPara('0km', a, 2026), 5);
  assert.equal(tasaPara('2026', a, 2026), 5);
  assert.equal(tasaPara('2021', a, 2026), 5);
  assert.equal(tasaPara('2020', a, 2026), 6);
  assert.equal(tasaPara('2018', a, 2026), 6);
  assert.equal(tasaPara('2017', a, 2026), 7);
  assert.equal(tasaPara('2014', a, 2026), 7);
  assert.equal(tasaPara('2013', a, 2026), 9, 'sin tramo, la tasa general');
  assert.equal(anioMinimo({ anio_minimo: 2014, antiguedad_max: null }, 2026), 2014);
  assert.equal(anioMinimo({ anio_minimo: 2014, antiguedad_max: 5 }, 2026), 2021);
  assert.equal(anioMinimo({ anio_minimo: null, antiguedad_max: null }, 2026), 0);
});

test('con los parámetros de la Mutual: 40 %, 1 a 24 cuotas, desde 2014 y tasa por modelo', async () => {
  sql(PARAMS_MUTUAL);
  let r = await pedir(agencia, { accion: 'yo' });
  assert.deepEqual(r.datos.plazos, Array.from({ length: 24 }, (_, i) => i + 1));
  // El modelo de 1995-2001 queda afuera.
  r = await pedir(agencia, { accion: 'modelos', marca: 1 });
  assert.deepEqual(r.datos.modelos.map((m) => m.nombre), ['SEDAN']);
  const [v1, v2] = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones;
  assert.deepEqual((await pedir(agencia, { accion: 'anios', ref: v2.ref })).datos.anios, ['2022', '2015']);
  const g = { ...gastosDe(GASTOS_DEFECTO), envio: 0, gestoria: 0 };
  for (const [ref, anio, valor, tasa] of [[v1.ref, '0km', 35_000_000, 5], [v1.ref, '2020', 18_000_000, 6], [v2.ref, '2015', 9_000_000, 7]]) {
    r = await pedir(agencia, { accion: 'cotizar', ref, anio, cuotas: 24 });
    assert.equal(r.status, 200, r.texto);
    sinFiltraciones(r.texto);
    const maximo = Math.floor(valor * 0.4 / 50000) * 50000;
    assert.equal(r.datos.maximo, maximo, anio);
    const esperado = simInterno({ capital: maximo, cuotas: 24, g, tasa });
    assert.equal(r.datos.cuota, esperado.cuota, `cuota ${anio}`);
    assert.equal(r.datos.opciones.length, 24);
  }
  assert.equal((await pedir(agencia, { accion: 'cotizar', ref: v1.ref, anio: '2020', cuotas: 25 })).status, 400);
  assert.equal((await pedir(agencia, { accion: 'cotizar', ref: v1.ref, anio: '2020', cuotas: 1 })).status, 200);
});

test('BCRA desde la agencia: color, nombre y resumen por entidad; lo histórico queda para la Mutual', async () => {
  sql(PARAMS_MUTUAL);
  await cargarCasosBCRA();
  let r = await pedir(agencia, { accion: 'bcra', cuit: '20-11111111-2' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.datos.semaforo, 'verde');
  assert.equal(r.datos.denominacion, 'PERSONA VERDE');
  assert.deepEqual(Object.keys(r.datos).sort(), ['bancos', 'consulta', 'cuit', 'denominacion', 'deuda_total', 'periodo', 'semaforo']);
  assert.ok(Array.isArray(r.datos.bancos) && r.datos.bancos.length > 0, 'las entidades con las que opera');
  for (const b of r.datos.bancos) assert.deepEqual(Object.keys(b).sort(), ['entidad', 'monto', 'situacion']);
  assert.equal(r.datos.deuda_total, r.datos.bancos.reduce((a, b) => a + b.monto, 0));
  const fila = JSON.parse(sql(`select to_jsonb(c) from public.consultas_bcra c where id = '${r.datos.consulta}'`));
  assert.equal(fila.consultado_por, 'Agencia · Salón Uno');
  assert.equal(fila.cuit, CUIT.verde);
  assert.ok(fila.resultado.deudas, 'la constancia guarda el detalle');
  r = await pedir(agencia, { accion: 'bcra', cuit: CUIT.amarillo });
  assert.equal(r.datos.semaforo, 'amarillo');
  r = await pedir(agencia, { accion: 'bcra', cuit: CUIT.rojo });
  assert.equal(r.datos.semaforo, 'rojo');
  r = await pedir(agencia, { accion: 'bcra', cuit: '20111111113' });
  assert.equal(r.status, 400);
  assert.equal(r.datos.error, 'cuit');
  // La vista previa de la Mutual consulta pero no guarda.
  const antes = sql('select count(*) from public.consultas_bcra');
  r = await pedir(emi, { accion: 'bcra', cuit: CUIT.verde });
  assert.equal(r.datos.semaforo, 'verde');
  assert.equal(r.datos.consulta, null);
  assert.equal(sql('select count(*) from public.consultas_bcra'), antes);
});

// ───────────────────────── Tercera parte: solicitud en pasos con documentos ─────────────────────────
import * as SOL from '../../docs/agencias/solicitud.js';

const ALMACEN = 'http://127.0.0.1:54344';
const objetos = async () => (await fetch(`${ALMACEN}/__objetos`)).json();
const PDF = (texto = 'hola') => new TextEncoder().encode(`%PDF-1.4\n% ${texto}\n%%EOF\n`);
const JPG = (n = 1) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, n, 0xff, 0xd9]);
const CBU = '2850590940090418135201'; // válido (dígitos verificadores)
const DATOS = { asociado: true, dni: '11111111', domicilio: 'Bv. Colón 135, Bell Ville', estado_civil: 'casado', matrimonio_lugar: 'Bell Ville', matrimonio_fecha: '2015-03-20', conyuge_nombre: 'GOMEZ MARIA', conyuge_dni: '22333444', conyuge_nacionalidad: 'Argentina', conyuge_domicilio: 'Bv. Colón 135, Bell Ville', conyuge_nacimiento: '1985-05-10', celular: '3534 123456', cbu: CBU, cuenta: 'propia' };

async function subir(jwt, id, slot, bytes, nombre = `${slot}.pdf`) {
  const fd = new FormData();
  fd.append('accion', 'archivo'); fd.append('id', id); fd.append('slot', slot);
  fd.append('archivo', new Blob([bytes]), nombre);
  const r = await fetch(FN, { method: 'POST', headers: { apikey: env.ANON_KEY, origin: 'http://127.0.0.1:8080', authorization: `Bearer ${jwt}` }, body: fd });
  const texto = await r.text();
  return { status: r.status, datos: JSON.parse(texto), texto };
}

test('las reglas de la solicitud: copia igual en la función, casilleros como en la base, CBU y datos', () => {
  assert.equal(readFileSync(new URL('../../supabase/functions/agencias/solicitud.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../../docs/agencias/solicitud.js', import.meta.url), 'utf8'));
  for (const cat of [...Object.keys(SOL.CATEGORIAS), 'otra']) for (const anio of ['0km', '2020']) {
    assert.deepEqual(JSON.parse(sql(`select to_json(gestor.docs_requeridos('${cat}', '${anio}'))`)).sort(), SOL.docsRequeridos(cat, anio).sort(), `${cat} ${anio}`);
  }
  for (const [k, d] of Object.entries(SOL.DOCS)) assert.equal(Number(sql(`select gestor.docs_maximo('${k}')`)), d.max, k);
  // Un solo casillero, para todas las categorías y también para un 0 km.
  for (const [cat, anio] of [['dependencia', '2020'], ['monotributo', '0km'], ['inscripto', '2019']]) assert.deepEqual(SOL.docsRequeridos(cat, anio), ['documentacion'], `${cat} ${anio}`);
  assert.equal(SOL.DOCS.documentacion.max, 40);
  // Las solicitudes anteriores (con sus archivos por grupo) se miden con los grupos de entonces; una sin archivos o nueva, con el único.
  const a = (slot) => ({ slot });
  assert.deepEqual(SOL.docsSinAdjuntar({ categoria: 'dependencia', anio: '2020', archivos: [] }), ['documentacion']);
  assert.deepEqual(SOL.docsSinAdjuntar({ categoria: 'dependencia', anio: '2020', archivos: [a('documentacion')] }), []);
  assert.deepEqual(SOL.docsSinAdjuntar({ categoria: 'dependencia', anio: '2020', archivos: [a('recibos'), a('dni')] }), ['titulo', 'servicio', 'cbu']);
  assert.deepEqual(SOL.docsSinAdjuntar({ categoria: 'monotributo', anio: '0km', archivos: [a('constancia'), a('pagos'), a('dni'), a('factura'), a('servicio'), a('cbu')] }), []);
  assert.ok(SOL.cbuValido(CBU));
  assert.ok(SOL.cbuValido('285 0590 9 4009041813520 1'.replace(/ /g, '')));
  for (const malo of ['2850590940090418135202', '2850591940090418135201', '285059094009041813520', 'abc']) assert.ok(!SOL.cbuValido(malo), malo);
  assert.equal(SOL.dniDelCuit('20-11111111-2'), '11111111');
  assert.equal(SOL.dniDelCuit('20-05555555-6'), '5555555');
  assert.equal(SOL.dniDelCuit('30-44444444-0'), '');
  assert.equal(SOL.relacionCuota(450_000, 1_000_000), 45);
  assert.equal(SOL.relacionCuota(1, 0), null);
  assert.deepEqual(SOL.revisarDatos(DATOS, '2026-11-17').datos, { ...DATOS, celular: '3534123456' });
  // domicilio por casilleros + nacionalidad y nacimiento (24/11/2026)
  const nuevo = { asociado: true, dni: '11111111', estado_civil: 'soltero', celular: '3534123456', nacionalidad: 'Argentina', nacimiento: '1980-02-03', dom_calle: 'Sabato', dom_numero: '1919', dom_piso: '2', dom_cp: '2550', dom_localidad: 'Bell Ville', dom_provincia: 'Córdoba' };
  assert.equal(SOL.revisarDatos(nuevo, '2026-11-24').datos.domicilio, 'Sabato 1919, piso 2, Bell Ville');
  assert.equal(SOL.revisarDatos({ ...nuevo, dom_localidad: '' }, '2026-11-24').errores.length, 1);
  // El código postal es obligatorio (27/11/2026). Las nupcias ya no se piden (28/11/2026).
  for (const malo of ['', '25', 'abcd']) assert.equal(SOL.revisarDatos({ ...nuevo, dom_cp: malo }, '2026-11-24').errores.length, 1, malo);
  assert.equal(SOL.revisarDatos({ ...nuevo, dom_cp: 'X2550XAB' }, '2026-11-24').datos.dom_cp, 'X2550XAB');
  assert.equal(SOL.revisarDatos({ ...DATOS, matrimonio_nupcias: '' }, '2026-11-24').errores, undefined);
  const { errores } = SOL.revisarDatos({ dni: '12', domicilio: 'x', estado_civil: 'casado', matrimonio_fecha: '2030-01-01', celular: '12', cbu: CBU.slice(0, 21) + '9' }, '2026-11-17');
  assert.equal(errores.length, 13, errores.join(' | ')); // 7 de antes + los 5 datos del cónyuge + «¿es asociado?»
  assert.deepEqual(SOL.revisarDatos({ ...DATOS, estado_civil: 'soltero' }, '2026-11-17').datos.matrimonio_lugar, undefined);
  assert.equal(SOL.revisarDatos({ ...DATOS, estado_civil: 'soltero' }, '2026-11-17').datos.conyuge_nombre, undefined);
  // Cuenta de un tercero: titular y su CUIT (válido); la relación es opcional.
  const tercero = { ...DATOS, cuenta: 'terceros', cuenta_titular: 'Autos del Sur SA', cuenta_cuit: '30-44444444-0', cuenta_relacion: 'Agencia vendedora' };
  assert.deepEqual(SOL.revisarDatos(tercero, '2026-11-17').datos, { ...tercero, celular: '3534123456', cuenta_cuit: '30444444440' });
  assert.equal(SOL.revisarDatos({ ...tercero, cuenta_cuit: '30444444441' }, '2026-11-17').errores.length, 1);
  assert.equal(SOL.revisarDatos({ ...tercero, cuenta_titular: '' }, '2026-11-17').errores.length, 1);
  assert.equal(SOL.revisarDatos({ ...DATOS, cuenta: '' }, '2026-11-17').errores.length, 1, 'hay que elegir de quién es la cuenta');
  // Sin CBU no se pide la cuenta (el CBU es opcional desde nov 2026).
  const { cbu: _c, cuenta: _q, ...sinCbu } = DATOS;
  assert.deepEqual(SOL.revisarDatos({ ...sinCbu, cuenta: 'propia' }, '2026-11-17').datos, { ...sinCbu, celular: '3534123456' });
  assert.equal(SOL.revisarDatos({ ...DATOS, cuenta: 'propia', cuenta_titular: 'X' }, '2026-11-17').datos.cuenta_titular, undefined);
  assert.deepEqual(SOL.tipoArchivo(PDF()), { tipo: 'application/pdf', ext: 'pdf' });
  assert.deepEqual(SOL.tipoArchivo(JPG()), { tipo: 'image/jpeg', ext: 'jpg' });
  assert.equal(SOL.tipoArchivo(new TextEncoder().encode('<html>')), null);
});

test('cuota deseada: en cada plazo, el monto más alto cuya cuota no pasa de lo pedido (sin dejar leer el valor)', async () => {
  // Parámetros propios (las pruebas de antes los cambian): 50 %, plazos 12/18/24/36, tasa 7 %, mismos gastos.
  sql(`update public.ajustes_agencias set habilitado = true, pct_financiable = 50, redondeo = 50000, plazos = '{12,18,24,36}', tasas = '[]', anio_minimo = null, antiguedad_max = null, tasa_mensual = 7,
       monto_minimo = 0, monto_maximo = null, gastos = '{"sellado":1.2,"arancel":0.1,"arancelMin":13000,"contratos":20000,"envio":20000,"gestoria":29000,"redondeo":null,"seguro":0.1,"administrativos":50,"cuotaSocial":200,"igr":3}';`);
  const ref = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones[0].ref;
  const g = { ...gastosDe(GASTOS_DEFECTO), gestoria: 0 }; // solo en la venta en la Mutual
  const cuotaDe = (monto, n) => simInterno({ capital: monto, cuotas: n, g, tasa: 7 }).cuota;
  // Un monto puede coincidir con un precio del doble por casualidad: acá se mira que no aparezcan palabras de InfoAuto ni nada sobre el máximo.
  const limpio = (texto) => assert.ok(!/codia|valuaci|precio|price|infoauto/i.test(texto), texto.slice(0, 300));
  const pedida = 1_000_000;
  const r = await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 24, cuota_max: pedida });
  assert.equal(r.status, 200, r.texto);
  limpio(r.texto);
  const d = r.datos;
  assert.equal(d.cuota_max, pedida);
  assert.ok(d.cuota <= pedida && d.monto <= d.maximo);
  assert.equal(d.cuota, cuotaDe(d.monto, 24));
  // Es el más alto: $ 50.000 más ya pasaría la cuota (salvo que ya esté en el máximo).
  if (d.monto < d.maximo) assert.ok(cuotaDe(d.monto + 50_000, 24) > pedida);
  // Cada plazo tiene su monto, y con más cuotas llega a más.
  assert.deepEqual(d.opciones.map((o) => o.cuotas), [12, 18, 24, 36]);
  for (const o of d.opciones) { assert.ok(o.cuota <= pedida && o.monto <= d.maximo); assert.equal(o.cuota, cuotaDe(o.monto, o.cuotas)); }
  const montos = d.opciones.map((o) => o.monto);
  assert.deepEqual([...montos].sort((x, y) => x - y), montos);

  // Una cuota muy alta no pasa del máximo; con un monto pedido menor, ese es el techo.
  let r2 = await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 36, cuota_max: 99_000_000 });
  assert.equal(r2.datos.monto, r2.datos.maximo);
  r2 = await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 36, cuota_max: 99_000_000, monto: 3_000_000 });
  assert.equal(r2.datos.monto, 3_000_000);
  // Una cuota que no alcanza ni para el monto mínimo del plazo: error claro.
  sql('update public.ajustes_agencias set monto_minimo = 1000000;');
  r2 = await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 12, cuota_max: 1_000 });
  assert.equal(r2.status, 400);
  assert.match(r2.datos.error || r2.texto, /cuota/i);
  sql('update public.ajustes_agencias set monto_minimo = 0;');
  // Sin cuota deseada, la respuesta es la de siempre (sin `monto` en los plazos).
  r2 = await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 24 });
  assert.ok(!('cuota_max' in r2.datos) && r2.datos.opciones.every((o) => !('monto' in o)));
});

test('historial: cada vendedor ve sus cotizaciones, la más nueva primero, sin valor ni CODIA', async () => {
  sql("update public.ajustes_agencias set habilitado = true, tope_diario = 500;");
  sql('delete from public.cotizaciones_agencia;');
  const ref = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones[0].ref;
  assert.equal((await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 12, vehiculo: 'MARCA UNO PRIMERA' })).status, 200);
  assert.equal((await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 24, vehiculo: 'MARCA UNO SEGUNDA' })).status, 200);
  const r = await pedir(agencia, { accion: 'cotizaciones' });
  assert.equal(r.status, 200, r.texto);
  const c = r.datos.cotizaciones;
  assert.deepEqual(c.map((x) => x.vehiculo), ['MARCA UNO SEGUNDA', 'MARCA UNO PRIMERA']);
  assert.ok(c.every((x) => x.monto > 0 && x.cuotas > 0 && x.cuota > 0));
  assert.ok(!/codia|valuaci|precio|price|infoauto|agencia_id|vendedor/i.test(r.texto), r.texto.slice(0, 300));
  // Lo de otra agencia no aparece, y la vista previa de la Mutual no tiene historial.
  sql("update public.cotizaciones_agencia set vendedor_id = null where vehiculo = 'MARCA UNO PRIMERA';");
  assert.deepEqual((await pedir(agencia, { accion: 'cotizaciones' })).datos.cotizaciones.map((x) => x.vehiculo), ['MARCA UNO SEGUNDA']);
});

test('ver mi solicitud: la agencia ve lo que envió, sin el % del valor del vehículo ni rutas de archivos, y solo lo suyo', async () => {
  const ag = sql(`select id from public.agencias where email = 'salon@test.local'`);
  const vt = sql(`select id from public.agencia_vendedores where email = 'salon@test.local'`);
  const id = '00000000-0000-4000-8000-0000000000a1';
  sql(`delete from public.solicitudes_credito;
       insert into public.solicitudes_credito (id, agencia_id, vendedor_id, agencia, cuit, denominacion, semaforo, vehiculo, anio, monto, cuotas, cuota, total, tasa, cft, estado, ingreso, relacion, categoria, datos, archivos)
       values ('${id}', '${ag}', '${vt}', 'Salón Uno', '20111111112', 'CLIENTE UNO', 'verde', 'X', 2024, 1000000, 12, 100000, 1200000, 5, 90, 'pendiente', 400000, 25, 'dependencia',
         '{"dni":"11111111","celular":"3534000000","pct_valor":48}',
         '[{"slot":"documentacion","nombre":"dni.pdf","tipo":"application/pdf","tamano":2048,"path":"secreto/ruta.pdf"}]');`);
  const r = await pedir(agencia, { accion: 'solicitud', id });
  assert.equal(r.status, 200, r.texto);
  const s = r.datos.solicitud;
  assert.equal(s.denominacion, 'CLIENTE UNO');
  assert.equal(s.datos.dni, '11111111');
  assert.equal(s.categoria, 'dependencia');
  assert.deepEqual(s.archivos.map((a) => a.nombre), ['dni.pdf']);
  assert.ok(!/pct_valor|secreto|ruta\.pdf|path|codia|valuaci|precio|price|infoauto/i.test(r.texto), r.texto.slice(0, 400));
  // Una que no existe o que no es suya no se ve; la Mutual (vista previa) usa su propia administración.
  assert.equal((await pedir(agencia, { accion: 'solicitud', id: '00000000-0000-4000-8000-0000000000b2' })).status, 404);
  assert.equal((await pedir(agencia, { accion: 'solicitud', id: 'no-es-un-id' })).status, 400);
  assert.equal((await pedir(emi, { accion: 'solicitud', id })).status, 400);
  sql(`update public.solicitudes_credito set vendedor_id = null where id = '${id}'`);
  assert.equal((await pedir(agencia, { accion: 'solicitud', id })).status, 404);
});

test('historial: eliminar oculta del historial pero no reinicia el tope ni borra el registro', async () => {
  sql("update public.ajustes_agencias set habilitado = true, tope_diario = 500;");
  sql('delete from public.cotizaciones_agencia;');
  const ref = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones[0].ref;
  for (const v of ['UNA', 'DOS', 'TRES']) assert.equal((await pedir(agencia, { accion: 'cotizar', ref, anio: '0km', cuotas: 12, vehiculo: 'MARCA ' + v })).status, 200);
  const lista = async () => (await pedir(agencia, { accion: 'cotizaciones' })).datos.cotizaciones;
  const [una] = (await lista()).filter((x) => x.vehiculo === 'MARCA UNA');
  assert.equal((await pedir(agencia, { accion: 'cotizacion_eliminar', id: 'x' })).status, 400);
  assert.equal((await pedir(agencia, { accion: 'cotizacion_eliminar', id: una.id })).status, 200);
  assert.deepEqual((await lista()).map((x) => x.vehiculo).sort(), ['MARCA DOS', 'MARCA TRES']);
  // La Mutual sigue viéndola y el tope diario la cuenta.
  assert.equal(sql("select count(*) from public.cotizaciones_agencia").toString().trim(), '3');
  assert.equal((await pedir(agencia, { accion: 'cotizacion_eliminar' })).status, 200);
  assert.deepEqual(await lista(), []);
});

test('semáforo: rojo, amarillo y sin antecedentes siguen, sujetos a revisión (las notas llegan a la Mutual)', async () => {
  sql(PARAMS_MUTUAL + "; delete from public.solicitudes_credito");
  await cargarCasosBCRA();
  const ref = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones[0].ref;
  const base = { accion: 'solicitar', ref, anio: '2024', cuotas: 24, vehiculo: 'MARCA UNO SEDAN 1.6', ingresos: true, ingreso: 3_000_000, categoria: 'dependencia', datos: DATOS, consentimiento: true };
  const rojo = (await pedir(agencia, { accion: 'bcra', cuit: CUIT.rojo })).datos.consulta;
  let r = await pedir(agencia, { ...base, consulta: rojo, datos: { ...DATOS, notas: 'La deuda del Central ya está paga.\n\n\nAdjunto libre deuda.' } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(sql(`select semaforo || ' ' || estado from public.solicitudes_credito where id = '${r.datos.id}'`), 'rojo cargando');
  assert.equal(sql(`select datos->>'notas' from public.solicitudes_credito where id = '${r.datos.id}'`), 'La deuda del Central ya está paga.\n\nAdjunto libre deuda.');
  const amarillo = (await pedir(agencia, { accion: 'bcra', cuit: CUIT.amarillo })).datos;
  assert.equal(amarillo.semaforo, 'amarillo');
  r = await pedir(agencia, { ...base, consulta: amarillo.consulta });
  assert.equal(r.status, 200, r.texto);
  assert.equal(sql(`select semaforo || ' ' || estado from public.solicitudes_credito where id = '${r.datos.id}'`), 'amarillo cargando');
  const nada = (await pedir(agencia, { accion: 'bcra', cuit: CUIT.nada })).datos;
  assert.equal(nada.semaforo, 'sin_datos');
  assert.equal((await pedir(agencia, { ...base, consulta: nada.consulta })).status, 200);
});

test('solicitud completa: ingresos, 45 %, datos, documentos a la carpeta privada y la Mutual los abre', async () => {
  sql(PARAMS_MUTUAL + "; delete from public.solicitudes_credito");
  await fetch(`${ALMACEN}/__objetos`, { method: 'DELETE' });
  await cargarCasosBCRA();
  const verde = (await pedir(agencia, { accion: 'bcra', cuit: CUIT.verde })).datos.consulta;
  const ref = (await pedir(agencia, { accion: 'versiones', marca: 1, grupo: 10 })).datos.versiones[0].ref;
  // 2024 → 40 % de 25.000.000 = 10.000.000; tasa 5 %; 24 cuotas.
  const g = { ...gastosDe(GASTOS_DEFECTO), envio: 0, gestoria: 0 };
  const cuota = simInterno({ capital: 10_000_000, cuotas: 24, g, tasa: 5 }).cuota;
  const base = { accion: 'solicitar', consulta: verde, ref, anio: '2024', cuotas: 24, vehiculo: 'MARCA UNO SEDAN 1.6', ingresos: true, categoria: 'monotributo', datos: { ...DATOS, monotributo_categoria: 'C' }, consentimiento: true };
  const justo = Math.ceil(cuota / 0.45);

  // Sin ingresos demostrables, con la cuota por encima del 45 %, con datos malos o sin conformidad: no.
  let r = await pedir(agencia, { ...base, ingresos: false, ingreso: justo });
  assert.equal(r.datos.error, 'ingresos');
  r = await pedir(agencia, { ...base, ingreso: Math.floor(cuota / 0.46) });
  assert.equal(r.status, 400);
  assert.equal(r.datos.error, 'relacion');
  assert.match(r.datos.mensaje, /supera el 45 %/);
  r = await pedir(agencia, { ...base, ingreso: justo, datos: { ...DATOS, cbu: CBU.slice(0, 21) + '0' } });
  assert.equal(r.datos.error, 'datos');
  assert.match(r.datos.mensaje, /CBU/);
  r = await pedir(agencia, { ...base, ingreso: justo, consentimiento: false });
  assert.equal(r.datos.error, 'consentimiento');
  r = await pedir(agencia, { ...base, ingreso: justo, categoria: 'otra' });
  assert.equal(r.datos.error, 'categoria');
  assert.equal(sql('select count(*) from public.solicitudes_credito'), '0');

  // La primera vez queda a medias, con un archivo: al armarla de nuevo se descarta, con su archivo.
  r = await pedir(agencia, { ...base, ingreso: justo });
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(r.datos.requeridos, ['documentacion']);
  const vieja = r.datos.id;
  assert.equal((await subir(agencia, vieja, 'documentacion', JPG())).status, 200);
  assert.equal((await objetos()).length, 1);
  r = await pedir(agencia, { ...base, ingreso: justo + 1000 });
  assert.equal(r.status, 200, r.texto);
  const id = r.datos.id;
  assert.notEqual(id, vieja);
  assert.equal(sql(`select count(*) from public.solicitudes_credito where id = '${vieja}'`), '0');
  assert.equal((await objetos()).length, 0, 'el archivo de la que quedó a medias se borró');
  const fila = () => JSON.parse(sql(`select to_jsonb(s) from public.solicitudes_credito s where id = '${id}'`));
  let s = fila();
  assert.equal(s.estado, 'cargando');
  assert.equal(+s.ingreso, justo + 1000);
  assert.equal(+s.relacion, SOL.relacionCuota(cuota, justo + 1000));
  assert.equal(s.categoria, 'monotributo');
  assert.equal(s.cliente, '3534123456');
  assert.deepEqual(s.datos, { ...DATOS, monotributo_categoria: 'C', celular: '3534123456', pct_valor: 40 });
  assert.equal(+s.cuota, cuota);

  // Mientras se carga no la ve nadie: ni la agencia en «Mis solicitudes» ni la Mutual puede resolverla.
  assert.equal((await pedir(agencia, { accion: 'solicitudes' })).datos.solicitudes.length, 0);
  const c = await entrar('emi@test.local', 'Clave-de-prueba-2026');
  assert.ok((await c.from('solicitudes_credito').update({ estado: 'aprobada' }).eq('id', id).select()).error, 'no se resuelve a medio cargar');

  // Archivos: solo PDF o JPG de verdad, en el casillero único, hasta el máximo; nada de otra agencia.
  r = await subir(agencia, id, 'documentacion', new TextEncoder().encode('<html>no</html>'), 'trampa.pdf');
  assert.equal(r.status, 415);
  r = await subir(agencia, id, 'recibos', PDF());
  assert.equal(r.status, 400, 'los casilleros por grupo ya no se usan');
  r = await subir(agencia, id, 'factura', PDF());
  assert.equal(r.status, 400, 'tampoco la factura: va con todo lo demás');
  assert.equal((await objetos()).length, 0, 'lo rechazado no queda guardado');
  const otra = (await entrar('salon3@test.local', 'Agencia-123456').catch(() => null))?.sesion?.access_token
    || await cuentaAgencia('salon3@test.local', 'Salón Tres');
  await pedir(otra, { accion: 'clave_definida' });
  r = await subir(otra, id, 'documentacion', PDF());
  assert.equal(r.status, 400);
  assert.equal((await objetos()).length, 0);
  r = await subir(agencia, id, 'documentacion', new Uint8Array(SOL.MAX_BYTES + 1).fill(0x25));
  assert.equal(r.status, 413);

  // Todo junto: nueve archivos de distintas cosas y después hasta llegar a 40, el máximo de una solicitud; el 41.º no entra.
  const nombres = ['constancia-1', 'pagos-1', 'pagos-2', 'pagos-3', 'dni-1', 'dni-2', 'titulo-1', 'servicio-1', 'cbu-1'];
  for (const [k, nombre] of nombres.entries()) {
    const b = nombre.startsWith('dni') || nombre.startsWith('servicio') ? JPG(k) : PDF(nombre);
    r = await subir(agencia, id, 'documentacion', b, `${nombre}.${b[0] === 0xff ? 'jpg' : 'pdf'}`);
    assert.equal(r.status, 200, r.texto);
  }
  for (let k = nombres.length; k < SOL.DOCS.documentacion.max; k++) assert.equal((await subir(agencia, id, 'documentacion', PDF(`extra ${k}`), `extra-${k}.pdf`)).status, 200);
  r = await subir(agencia, id, 'documentacion', JPG(9));
  assert.equal(r.status, 400, 'hasta 40 archivos');
  assert.match(r.datos.mensaje, /demasiados/);
  r = await pedir(agencia, { accion: 'enviar', id });
  assert.equal(r.status, 200, r.texto);
  s = fila();
  assert.equal(s.estado, 'pendiente');
  assert.ok(s.enviada);
  assert.equal(s.archivos.length, 40);
  assert.ok(s.archivos.every((a) => a.path.startsWith(`${id}/`) && /^[0-9a-f]{64}$/.test(a.sha256)));
  assert.equal((await objetos()).length, 40);
  assert.equal((await subir(agencia, id, 'documentacion', PDF())).status, 400, 'enviada, ya no admite archivos');

  // La agencia la ve pendiente y no puede pedir los documentos; la Mutual sí, con enlaces que bajan lo mismo.
  r = await pedir(agencia, { accion: 'solicitudes' });
  assert.equal(r.datos.solicitudes.length, 1);
  assert.equal((await pedir(agencia, { accion: 'archivos', id })).status, 400);
  r = await pedir(emi, { accion: 'archivos', id });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.datos.archivos.length, 40);
  const pago2 = r.datos.archivos.find((a) => a.nombre === 'pagos-2.pdf');
  assert.equal(pago2.slot, 'documentacion');
  const bajado = new Uint8Array(await (await fetch(pago2.url)).arrayBuffer());
  assert.deepEqual(bajado, PDF('pagos-2'));
  assert.equal((await fetch(pago2.url.replace(/token=[^&]+/, 'token=otro'))).status, 400, 'sin la firma no se abre');
  assert.equal((await fetch(`${env.SUPABASE_URL}/storage/v1/object/solicitudes/${s.archivos[0].path}`, { headers: { apikey: env.ANON_KEY } })).status, 403, 'sin la clave de servicio no se lee');

  // Una segunda para el mismo cliente, con la primera pendiente: no.
  r = await pedir(agencia, { ...base, ingreso: justo });
  assert.equal(r.status, 409);

  // La Mutual la pasa a «En análisis» (migración 0041): sigue sin resolver, la agencia lo ve y no puede mandar otra del mismo cliente.
  const an = await c.from('solicitudes_credito').update({ estado: 'en_analisis', nota: 'Falta el recibo de este mes' }).eq('id', id).select();
  assert.ifError(an.error);
  assert.equal(an.data[0].estado, 'en_analisis');
  assert.equal(an.data[0].resuelto, null, 'en análisis no es una resolución');
  assert.equal(an.data[0].resuelto_por, '');
  r = await pedir(agencia, { accion: 'solicitudes' });
  assert.equal(r.datos.solicitudes[0].estado, 'en_analisis');
  assert.equal(r.datos.solicitudes[0].nota, 'Falta el recibo de este mes');
  assert.equal((await pedir(agencia, { ...base, ingreso: justo })).status, 409, 'en análisis sigue abierta');

  // La Mutual la aprueba; la agencia ve la respuesta.
  const u = await c.from('solicitudes_credito').update({ estado: 'aprobada', nota: 'Que venga a firmar' }).eq('id', id).select();
  assert.ifError(u.error);
  assert.equal(u.data[0].resuelto_por, 'Emi');
  assert.ok((await c.from('solicitudes_credito').update({ estado: 'cargando' }).eq('id', id)).error, 'no se vuelve a «cargando»');
  r = await pedir(agencia, { accion: 'solicitudes' });
  assert.equal(r.datos.solicitudes[0].estado, 'aprobada');
  assert.equal(r.datos.solicitudes[0].nota, 'Que venga a firmar');
  const ca = await entrar('salon@test.local', 'Agencia-123456');
  assert.ok((await ca.from('solicitudes_credito').select('*')).error, 'la agencia no lee la tabla');
});

test('crear una agencia desde la app: cuenta con clave provisoria al azar, habilitada, y la agencia elige la suya', async () => {
  const datos = { accion: 'crear_agencia', nombre: 'Salón Nuevo', email: 'Nuevo@Salon.Test', notas: 'prueba' };
  // Una agencia no puede crear otras agencias.
  assert.equal((await pedir(agencia, datos)).status, 400);
  assert.equal(sql(`select count(*) from public.agencias where email = 'nuevo@salon.test'`), '0');
  // Datos que faltan o están mal.
  assert.equal((await pedir(emi, { ...datos, email: 'sin-arroba' })).status, 400);
  assert.equal((await pedir(emi, { ...datos, nombre: '' })).status, 400);
  // El alta: devuelve la clave una sola vez y la agencia queda habilitada, con clave temporal.
  const r = await pedir(emi, datos);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.datos.email, 'nuevo@salon.test');
  assert.match(r.datos.clave, /^[A-HJ-NP-Za-km-z2-9]{12}$/);
  const fila = JSON.parse(sql(`select to_jsonb(a) from public.agencias a where email = 'nuevo@salon.test'`));
  assert.equal(fila.activa, true);
  assert.equal(fila.clave_temporal, true);
  assert.equal(fila.nombre, 'Salón Nuevo');
  assert.ok(!JSON.stringify(fila).includes(r.datos.clave), 'la clave no se guarda en ningún campo');
  // La agencia entra con la provisoria, la función le pide elegir otra, y después cotiza.
  const jwt = (await entrar('nuevo@salon.test', r.datos.clave)).sesion.access_token;
  assert.equal((await pedir(jwt, { accion: 'yo' })).datos.clave_temporal, true);
  assert.equal((await pedir(jwt, { accion: 'marcas' })).status, 403, 'con la clave provisoria no se cotiza');
  assert.equal((await pedir(jwt, { accion: 'clave_definida' })).status, 200);
  assert.equal((await pedir(jwt, { accion: 'yo' })).datos.clave_temporal, false);
  // Dos claves provisorias seguidas no se repiten.
  const r2 = await pedir(emi, { ...datos, nombre: 'Otro', email: 'otro@salon.test' });
  assert.equal(r2.status, 200);
  assert.notEqual(r2.datos.clave, r.datos.clave);
  // Un email que ya tiene cuenta no se pisa.
  const dup = await pedir(emi, datos);
  assert.equal(dup.status, 409);
  assert.match(dup.texto, /Ya existe una cuenta/);
  // Si no se puede habilitar (ya hay 30 activas), la cuenta recién creada no queda suelta.
  sql(`insert into public.agencias (nombre, email) select 'L' || g, 'l' || g || '@x.local' from generate_series(1, 30 - (select count(*)::int from public.agencias where activa)) g`);
  const llena = await pedir(emi, { ...datos, email: 'llena@salon.test' });
  assert.equal(llena.status, 400);
  assert.match(llena.texto, /30 agencias activas/);
  sql(`delete from public.agencias where email like '%@x.local'`);
  const { data } = await servicio().auth.admin.listUsers({ perPage: 200 });
  assert.ok(!data.users.some((u) => u.email === 'llena@salon.test'), 'la cuenta de un alta fallida se borra');
  // La clave no queda en los registros de la función.
  const logs = (await import('node:fs')).existsSync(`${process.env.STACK || ''}/logs/agencias.log`) ? (await import('node:fs')).readFileSync(`${process.env.STACK}/logs/agencias.log`, 'utf8') : '';
  assert.ok(!logs.includes(r.datos.clave), 'la clave provisoria no se registra');
});

test('simulación rápida: solo la agencia marcada, con capital, cuotas, tasa y gastos a mano; no se registra', async () => {
  sql(`update public.ajustes_agencias set habilitado = true, tasas = '[]', tasa_mensual = 7, plazos = '{12,18,24,36}'; delete from public.cotizaciones_agencia;
       update public.agencias set simulacion_rapida = false;`);
  const gastos = { sellado: 1.2, arancel: 0.1, arancelMin: 13000, contratos: 20000, envio: 0, gestoria: 0, seguro: 0.1, administrativos: 50, cuotaSocial: 200, igr: 3 };
  const pedido = { accion: 'rapida', capital: 5_000_000, cuotas: 12, tasa: 6, gastos };

  // Sin la marca: ni la opción en `yo` ni la acción.
  assert.equal((await pedir(agencia, { accion: 'yo' })).datos.rapida, undefined);
  assert.equal((await pedir(agencia, pedido)).status, 400);
  assert.equal((await pedir(emi, pedido)).status, 400, 'la vista previa de la Mutual tampoco');

  // Sin `simulacion_completa` (0050) solo cuentan capital y cuotas: la tasa (`tasa_rapida`, 6) y los gastos son los de la Mutual.
  sql(`select set_config('gestor.autor', 'Claude', false); update public.agencias set simulacion_rapida = true, simulacion_completa = false where email = 'salon@test.local';`);
  const basica = (await pedir(agencia, { accion: 'yo' })).datos;
  assert.equal(basica.rapida.completa, false);
  assert.deepEqual(basica.rapida, { completa: false }, 'una agencia básica no recibe ni la tasa ni el detalle de los gastos');
  const ajustes = sql(`select gastos::text from public.ajustes_agencias`);
  const gMutual = JSON.parse(ajustes);
  const rb = await pedir(agencia, { accion: 'rapida', capital: 5_000_000, cuotas: 12, tasa: 1, gastos: { ...gastos, contratos: 999999 } });
  assert.equal(rb.status, 200, rb.texto);
  const espBasica = simularCredito({ capital: 5_000_000, cuotas: 12, g: { ...Object.fromEntries(Object.keys(gastos).map((k) => [k, Number(gMutual[k]) || 0])), redondeo: null }, tasa: 6 });
  assert.equal(rb.datos.tasa, undefined, 'una agencia básica no recibe la tasa');
  assert.equal(rb.datos.sellado, undefined, 'ni el detalle de los gastos');
  assert.equal(rb.datos.arancel, undefined);
  assert.ok(rb.datos.gastos_otorgamiento > 0, 'pero sí el total de gastos');
  assert.equal(rb.datos.cuota, espBasica.cuota, 'los gastos que manda una agencia básica se ignoran');

  sql(`select set_config('gestor.autor', 'Claude', false); update public.agencias set simulacion_completa = true where email = 'salon@test.local';`);
  const yo = (await pedir(agencia, { accion: 'yo' })).datos;
  assert.equal(yo.rapida.completa, true);
  assert.equal(yo.rapida.tasa, 7);
  assert.equal(yo.rapida.gastos.contratos, 20000);

  const r = await pedir(agencia, pedido);
  assert.equal(r.status, 200, r.texto);
  const esperado = simularCredito({ capital: 5_000_000, cuotas: 12, g: { ...gastos, redondeo: null }, tasa: 6 });
  assert.equal(r.datos.cuota, esperado.cuota);
  assert.equal(r.datos.total, esperado.totalCredito);
  assert.equal(r.datos.gastos_otorgamiento, esperado.gastos);
  assert.equal(r.datos.sellado, esperado.sellado);
  assert.equal(r.datos.arancel, esperado.arancel);
  for (const k of ['tna', 'tea', 'cft']) assert.equal(r.datos[k], undefined, `la simulación rápida no informa ${k}`);
  assert.equal(sql('select count(*) from public.cotizaciones_agencia'), '0', 'no cuenta para el tope ni queda registrada');

  assert.equal((await pedir(agencia, { ...pedido, capital: 0 })).status, 400);
  assert.equal((await pedir(agencia, { ...pedido, cuotas: 0 })).status, 400);
  sql(`update public.agencias set simulacion_rapida = false;`);
});

test('vendedores: la Mutual los da de alta, cada uno ve solo lo suyo y pausar corta el acceso', async () => {
  const ag = sql(`select id from public.agencias where email = 'salon@test.local'`);
  const alta = { accion: 'crear_vendedor', agencia: ag, nombre: 'Vendedora Dos', email: 'Dos@Salon.Test' };
  // La agencia no da de alta vendedores; faltan datos o la agencia no existe: no.
  assert.equal((await pedir(agencia, alta)).status, 400);
  assert.equal((await pedir(emi, { ...alta, email: 'sin-arroba' })).status, 400);
  assert.equal((await pedir(emi, { ...alta, nombre: '' })).status, 400);
  assert.equal((await pedir(emi, { ...alta, agencia: '00000000-0000-0000-0000-000000000000' })).status, 400);
  // El alta devuelve la clave una sola vez y no queda guardada.
  const r = await pedir(emi, alta);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.datos.email, 'dos@salon.test');
  assert.match(r.datos.clave, /^[A-HJ-NP-Za-km-z2-9]{12}$/);
  assert.ok(!sql(`select to_jsonb(v) from public.agencia_vendedores v where email = 'dos@salon.test'`).includes(r.datos.clave));
  assert.equal((await pedir(emi, alta)).status, 409, 'un email con cuenta no se pisa');
  // La cuenta existente de la agencia quedó como titular.
  assert.equal(sql(`select titular from public.agencia_vendedores where email = 'salon@test.local'`), 't');
  // Entra con la provisoria, elige la suya, y sabe quién es.
  const dos = (await entrar('dos@salon.test', r.datos.clave)).sesion.access_token;
  assert.equal((await pedir(dos, { accion: 'yo' })).datos.clave_temporal, true);
  assert.equal((await pedir(dos, { accion: 'clave_definida' })).status, 200);
  const yo = (await pedir(dos, { accion: 'yo' })).datos;
  assert.equal(yo.agencia, 'Salón Uno');
  assert.equal(yo.vendedor, 'Vendedora Dos');
  assert.equal(yo.titular, false);
  assert.equal((await pedir(agencia, { accion: 'yo' })).datos.titular, true);
  // Cada uno ve solo sus solicitudes.
  const vt = sql(`select id from public.agencia_vendedores where email = 'salon@test.local'`);
  const vd = sql(`select id from public.agencia_vendedores where email = 'dos@salon.test'`);
  sql(`delete from public.solicitudes_credito;
       insert into public.solicitudes_credito (agencia_id, vendedor_id, agencia, cuit, denominacion, semaforo, vehiculo, anio, monto, cuotas, cuota, total, tasa, cft, estado)
       select '${ag}', v.id, 'Salón Uno', '20111111112', v.n, 'verde', 'X', 2024, 1000000, 12, 100000, 1200000, 5, 90, 'pendiente'
         from (values ('${vt}'::uuid, 'DEL TITULAR'), ('${vd}'::uuid, 'DE LA DOS')) v(id, n)`);
  const mias = (a) => pedir(a, { accion: 'solicitudes' }).then((x) => x.datos.solicitudes.map((s) => s.denominacion));
  assert.deepEqual(await mias(agencia), ['DEL TITULAR']);
  assert.deepEqual(await mias(dos), ['DE LA DOS']);
  // Pausar a la vendedora la deja afuera; la titular sigue; pausar la agencia corta a todos.
  sql(`update public.agencia_vendedores set activo = false where email = 'dos@salon.test'`);
  assert.equal((await pedir(dos, { accion: 'yo' })).status, 403);
  assert.equal((await pedir(agencia, { accion: 'yo' })).status, 200);
  sql(`update public.agencia_vendedores set activo = true where email = 'dos@salon.test'`);
  assert.equal((await pedir(dos, { accion: 'yo' })).status, 200);
  sql(`update public.agencias set activa = false where id = '${ag}'`);
  assert.equal((await pedir(dos, { accion: 'yo' })).status, 403);
  assert.equal((await pedir(agencia, { accion: 'yo' })).status, 403);
  sql(`update public.agencias set activa = true where id = '${ag}'; delete from public.solicitudes_credito`);
});

test('agencias conectadas: el latido la muestra conectada unos minutos; la Mutual lo ve y las agencias no', async () => {
  sql('update public.ajustes_agencias set habilitado = true; delete from public.agencia_presencia');
  const ag = sql(`select id from public.agencias where email = 'salon@test.local'`);
  const vt = sql(`select id from public.agencia_vendedores where email = 'salon@test.local'`);
  const lista = async (jwt) => {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/agencias_conectadas`, {
      method: 'POST', headers: { apikey: env.ANON_KEY, authorization: `Bearer ${jwt}`, 'content-type': 'application/json' }, body: '{}',
    });
    return { status: r.status, filas: r.ok ? await r.json() : [] };
  };
  const titular = async () => (await lista(emi)).filas.find((f) => f.vendedor_id === vt);
  // Sin latido figura, pero desconectada y sin hora.
  let f = await titular();
  assert.equal(f.conectado, false);
  assert.equal(f.hace_seg, null);
  // La vista previa de la Mutual no cuenta como agencia.
  assert.equal((await pedir(emi, { accion: 'latido' })).status, 200);
  assert.equal(sql('select count(*) from public.agencia_presencia'), '0');
  // El latido de la agencia la conecta.
  assert.equal((await pedir(agencia, { accion: 'latido' })).status, 200);
  f = await titular();
  assert.equal(f.conectado, true);
  assert.ok(f.hace_seg < 60);
  // Con un latido de hace 2 minutos sigue conectada (un aviso perdido no la apaga); pasados 150 segundos, no.
  sql(`update public.agencia_presencia set momento = now() - interval '120 seconds'`);
  assert.equal((await titular()).conectado, true);
  sql(`update public.agencia_presencia set momento = now() - interval '151 seconds'`);
  f = await titular();
  assert.equal(f.conectado, false);
  assert.ok(f.hace_seg >= 150);
  // Un latido nuevo la vuelve a conectar, pisando la fila: no queda historial de latidos.
  assert.equal((await pedir(agencia, { accion: 'latido' })).status, 200);
  assert.equal((await titular()).conectado, true);
  assert.equal(sql(`select count(*) from public.agencia_presencia where vendedor_id = '${vt}'`), '1');
  assert.equal(sql(`select count(*) from gestor.cambios where tabla = 'agencia_presencia'`), '0');
  // Una agencia pausada no deja latido y no figura en la lista.
  sql(`update public.agencias set activa = false where id = '${ag}'`);
  assert.equal((await pedir(agencia, { accion: 'latido' })).status, 403);
  assert.equal((await lista(emi)).filas.some((x) => x.agencia_id === ag), false);
  sql(`update public.agencias set activa = true where id = '${ag}'`);
  // La lista es solo de la Mutual: una agencia no la lee, ni la tabla.
  assert.notEqual((await lista(agencia)).status, 200);
  const tabla = await fetch(`${env.SUPABASE_URL}/rest/v1/agencia_presencia?select=*`, { headers: { apikey: env.ANON_KEY, authorization: `Bearer ${agencia}` } });
  assert.notEqual(tabla.status, 200);
  sql('delete from public.agencia_presencia');
});

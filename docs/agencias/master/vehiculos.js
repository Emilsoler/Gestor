// Solapa «Vehículos» del panel máster (pedido de la persona, 30/11/2026): el precio de InfoAuto de un vehículo, con la
// misma búsqueda asistida de Créditos y Cobros → Vehículo (Marca → Modelo → Año → Versión → Precio, o por nombre).
// Solo existe en el panel: las agencias no ven precios (licencia de InfoAuto) y la función `infoauto` las rechaza.
// No se guarda nada: es una consulta de referencia.
import { esc, plata } from '../../cobranzas/textos.js';
import { modeloSimple, preciosPorAnio, rangoAnios, enPesos } from '../../cobranzas/vehiculos.js';

export const nuevoVehiculos = () => ({
  marcas: null, marcasCargando: false, marcasError: '', fm: '', marca: '', grupo: '', grupos: null, gruposCargando: false,
  q: '', texto: false, buscando: false, lista: null, incompleta: false, fab: '', fv: '', sel: null, precios: null, cero: null,
  anio: '', cargando: false, errorPrecios: '', error: '', pedido: 0, foto: '', fotoCargando: false,
});

const sinTildes = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const coincide = (texto, filtro) => { const f = sinTildes(filtro).trim(); return !f || f.split(/\s+/).every((p) => sinTildes(texto).includes(p)); };

/** Los años de fabricación de las versiones de la lista (del más nuevo al más viejo), con «0km» arriba si alguna lo tiene. */
function aniosDeFabricacion(lista) {
  const xs = new Set();
  for (const m of lista || []) if (m.desde && m.hasta && m.hasta - m.desde < 80) for (let y = m.desde; y <= m.hasta; y++) xs.add(y);
  const anios = [...xs].sort((a, b) => b - a).map(String);
  return (lista || []).some((m) => m.tiene0km) ? ['0km', ...anios] : anios;
}
const fabricadaEn = (m, fab) => !fab || (fab === '0km' ? m.tiene0km : m.desde && m.hasta && m.desde <= +fab && +fab <= m.hasta);

/** Las filas de precio de la versión elegida: 0km (lista) y los usados por año. */
function filasDePrecio(V) {
  const cero = enPesos(V.cero?.list_price);
  return [...(cero ? [['0km', cero]] : []), ...preciosPorAnio(V.precios).map((p) => [String(p.anio), p.pesos])];
}

/** El precio que se muestra en grande: el del año marcado; sin año marcado, ninguno. */
const precioElegido = (V) => filasDePrecio(V).find(([k]) => k === V.anio) || null;

export function htmlVehiculos(V) {
  const item = (sel, datos, cuerpo) => `<button type="button" class="va-item${sel ? ' elegida' : ''}" ${datos} aria-pressed="${!!sel}">${cuerpo}</button>`;
  const nada = (t) => `<p class="hint va-nada">${esc(t)}</p>`;
  const col = (titulo, cuerpo, { filtro = '', ancho = false, id = '' } = {}) => `<div class="va-col${ancho ? ' va-ancha' : ''}"${id ? ` id="${id}"` : ''}><h4>${titulo}</h4>${filtro}<div class="va-lista">${cuerpo}</div></div>`;
  const filtro = (k, ph, rotulo) => `<input type="search" class="va-filtro" data-k="ag.veh.${k}" value="${esc(V[k])}" placeholder="${esc(ph)}" aria-label="${esc(rotulo)}" autocomplete="off">`;

  const marcas = (V.marcas || []).filter((m) => coincide(m.name, V.fm));
  const cMarca = col('Marca', V.marcasCargando ? nada('Cargando marcas…') : V.marcas
    ? (marcas.length ? marcas.map((m) => item(String(m.id) === V.marca, `data-a="vh-marca" data-v="${m.id}"`, esc(m.name))).join('') : nada('Ninguna marca coincide.'))
    : nada(V.marcasError ? 'No se pudieron traer las marcas.' : 'Cargando marcas…'), { filtro: filtro('fm', 'Escribí la marca', 'Buscar una marca') });

  const cModelo = col('Modelo', V.gruposCargando ? nada('Cargando modelos…') : V.grupos
    ? (V.grupos.length ? V.grupos.map((g) => item(String(g.id) === V.grupo, `data-a="vh-grupo" data-v="${g.id}"`, esc(g.nombre))).join('') : nada('Esta marca no tiene modelos con precio.'))
    : nada(V.texto ? 'Buscaste por nombre.' : 'Elegí una marca.'));

  const anios = V.buscando ? [] : aniosDeFabricacion(V.lista);
  const cAnio = col('Año', V.lista && anios.length
    ? item(!V.fab, 'data-a="vh-fab" data-v=""', 'Todos') + anios.map((y) => item(V.fab === y, `data-a="vh-fab" data-v="${y}"`, `<span class="mono">${y}</span>`)).join('')
    : nada(V.lista ? 'Sin años informados.' : '—'));

  const versiones = (V.lista || []).filter((m) => fabricadaEn(m, V.fab) && coincide(`${m.descripcion} ${m.marca} ${m.grupo}`, V.fv));
  const cVersion = col('Versión', V.buscando ? nada('Buscando…') : V.lista
    ? (versiones.length ? versiones.map((m) => item(V.sel?.codia === m.codia, `data-a="vh-version" data-v="${m.codia}"`,
        `<b>${esc(m.descripcion || 'Sin descripción')}</b><span class="sub">${esc([V.texto ? [m.marca, m.grupo].filter(Boolean).join(' · ') : '', rangoAnios(m)].filter(Boolean).join(' · '))}</span>`)).join('')
      + (V.incompleta ? nada('Hay más versiones: escribí algo más preciso para achicar la búsqueda.') : '')
      : nada(V.lista.length ? 'Ninguna versión coincide.' : 'No se encontraron versiones.'))
    : nada('Elegí el modelo.'), { filtro: V.lista && V.lista.length > 8 ? filtro('fv', 'Buscar versión', 'Buscar una versión') : '', ancho: true });

  let precio;
  if (!V.sel) precio = nada('Elegí la versión.');
  else if (V.cargando) precio = nada('Buscando el precio…');
  else if (V.errorPrecios) precio = `<div class="aviso-chico" role="alert"><p class="m0">${esc(V.errorPrecios)}</p><button class="btn small" type="button" data-a="vh-reintentar">Reintentar</button></div>`;
  else {
    const filas = filasDePrecio(V);
    precio = filas.length
      ? filas.map(([k, pesos]) => item(V.anio === k, `data-a="vh-precio" data-v="${k}"`, `<span class="mono">${k}</span><span class="mono va-plata">${esc(plata(pesos))}</span>`)).join('')
      : nada('InfoAuto no informa precios para esta versión.');
  }
  const cPrecio = col('Precio', precio, { id: 'vhPrecios' });

  const e = V.sel && !V.cargando && !V.errorPrecios ? precioElegido(V) : null;
  const resumen = e ? `<div class="va-resumen" id="vhResumen" role="status">
      <span class="hint">${esc([V.sel.marca, V.sel.grupo].filter(Boolean).join(' · '))}</span>
      <b>${esc(V.sel.descripcion || 'Vehículo')}</b>
      <span>${e[0] === '0km' ? '0km (precio de lista)' : `Año ${esc(e[0])} (usado)`}</span>
      <strong class="mono">${esc(plata(e[1]))}</strong></div>` : '';

  // La foto es del modelo (InfoAuto no la separa por año). Sin versión elegida queda el lugar reservado.
  const fotoCaja = V.foto
    ? `<figure class="va-foto con-foto"><img src="${esc(V.foto)}" alt="Foto de ${esc([V.sel.marca, V.sel.grupo, V.sel.descripcion].filter(Boolean).join(' '))}"><figcaption>Foto de referencia</figcaption></figure>`
    : `<div class="va-foto${V.sel ? '' : ' va-foto-vacia'}"><span>${!V.sel ? 'Foto del vehículo' : V.fotoCargando ? 'Buscando la foto…' : 'Sin foto de esta versión'}</span></div>`;

  return `<section class="card va-card">
    <div class="va-cab"><div class="va-cab-izq">
    <div class="card-cab"><h3>Precio InfoAuto del vehículo</h3></div>
    <form id="fVehiculoPanel" class="va-buscar" novalidate role="search"><input type="search" data-k="ag.veh.q" value="${esc(V.q)}" autocomplete="off" placeholder="O buscá por nombre: amarok, onix…" maxlength="60" aria-label="Buscar un vehículo por nombre"><button class="btn small primary" type="submit" ${V.buscando ? 'disabled' : ''}>${V.buscando ? 'Buscando…' : 'Buscar'}</button></form>
    </div>${fotoCaja}</div>
    ${V.marcasError ? `<div class="aviso-chico" role="alert"><p class="m0">${esc(V.marcasError)}</p><button class="btn small" type="button" data-a="vh-marcas">Reintentar</button></div>` : ''}
    ${V.error ? `<p class="aviso-chico" role="alert">${esc(V.error)}</p>` : ''}
    <div class="va-cols">${cMarca}${cModelo}${cAnio}${cVersion}${cPrecio}</div>
    ${resumen}
    <div class="actions"><button class="btn small" type="button" data-a="vh-limpiar">Nueva búsqueda</button></div>
    <p class="hint m0">Precios de referencia de InfoAuto, en pesos. Los usados son los de mercado del año en curso. Solo lo ven las cuentas máster.</p>
  </section>`;
}

/** Los pedidos a InfoAuto. `c`: { veh() → estado, render(), limpiar(), api: { una, todo, mensaje } }. */
export function controlVehiculos(c) {
  // Cada elección invalida las respuestas que todavía no llegaron de la anterior (`V.pedido`). Si se cerró la sesión,
  // el estado es otro y lo que llegue tarde no se dibuja.
  const vigente = (V, n) => c.veh() === V && n === V.pedido;
  const falla = (e) => (e.sinSesion ? c.api.mensaje(e) : e.message || 'No se pudo consultar a InfoAuto');
  const limpiarVersion = (V) => Object.assign(V, { lista: null, incompleta: false, fab: '', fv: '', sel: null, precios: null, cero: null, anio: '', errorPrecios: '', cargando: false, foto: '', fotoCargando: false });

  async function marcas() {
    const V = c.veh();
    if (V.marcas || V.marcasCargando) return;
    V.marcasCargando = true; V.marcasError = ''; c.render();
    try {
      const { lista } = await c.api.todo('/brands/');
      V.marcas = lista.filter((m) => m && Number.isFinite(+m.id) && m.name).map((m) => ({ id: +m.id, name: String(m.name) })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    } catch (e) { V.marcasError = e.sinSesion ? c.api.mensaje(e) : `No se pudieron traer las marcas. ${e.message || ''}`.trim(); }
    V.marcasCargando = false;
    if (c.veh() === V) c.render();
  }

  async function marca(id) {
    const V = c.veh(), n = ++V.pedido;
    Object.assign(V, { marca: String(id), grupo: '', grupos: null, gruposCargando: true, texto: false, error: '', buscando: false });
    limpiarVersion(V); c.render();
    try {
      const { lista } = await c.api.todo(`/brands/${+id}/groups/`);
      if (!vigente(V, n)) return;
      V.grupos = lista.filter((g) => g && Number.isFinite(+g.id) && g.name && (g.prices || g.list_price))
        .map((g) => ({ id: +g.id, nombre: String(g.name).replace(/\s+/g, ' ').trim() })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    } catch (e) { if (!vigente(V, n)) return; V.error = falla(e); }
    V.gruposCargando = false; c.render();
  }

  async function grupo(id) {
    const V = c.veh(), n = ++V.pedido;
    if (!V.marca) return;
    Object.assign(V, { grupo: String(id), error: '', buscando: true });
    limpiarVersion(V); c.render();
    const nm = (V.marcas || []).find((m) => String(m.id) === V.marca)?.name || '', ng = (V.grupos || []).find((g) => String(g.id) === V.grupo)?.nombre || '';
    try {
      const r = await c.api.todo(`/brands/${+V.marca}/groups/${+id}/models/`);
      if (!vigente(V, n)) return;
      V.lista = r.lista.map(modeloSimple).filter(Boolean).map((m) => ({ ...m, marca: m.marca || nm, grupo: m.grupo || ng }))
        .sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es'));
      V.incompleta = !r.completa;
    } catch (e) { if (!vigente(V, n)) return; V.error = falla(e); }
    V.buscando = false; c.render();
  }

  async function buscar() {
    const V = c.veh(), texto = String(V.q).trim();
    if (!texto) { V.error = 'Escribí parte del nombre (por ejemplo, amarok) o elegí una marca.'; c.render(); return; }
    const n = ++V.pedido;
    Object.assign(V, { marca: '', grupo: '', grupos: null, gruposCargando: false, texto: true, error: '', buscando: true });
    limpiarVersion(V); c.render();
    try {
      const r = await c.api.todo('/search/', { query_string: texto }, 5);
      if (!vigente(V, n)) return;
      V.lista = r.lista.map(modeloSimple).filter(Boolean);
      V.incompleta = !r.completa;
    } catch (e) { if (!vigente(V, n)) return; V.error = falla(e); }
    V.buscando = false; c.render();
  }

  /** El año filtra las versiones; con una versión elegida, marca ese año en el precio (si lo tiene). */
  function fab(y) {
    const V = c.veh();
    V.fab = y;
    if (V.sel && !fabricadaEn(V.sel, y)) Object.assign(V, { sel: null, precios: null, cero: null, anio: '', errorPrecios: '', cargando: false, foto: '', fotoCargando: false });
    else if (V.sel && y) V.anio = y;
    c.render();
  }

  /** La foto va aparte para no demorar el precio. Si falla, queda «sin foto». */
  async function traerFoto(V, m) {
    let foto = '';
    try {
      const r = await c.api.una(`/models/${m.codia}/foto`);
      if (/^data:image\/(jpeg|png|webp);base64,/.test(r?.foto || '')) foto = r.foto;
    } catch { /* sin foto */ }
    if (c.veh() !== V || V.sel !== m) return;
    Object.assign(V, { foto, fotoCargando: false }); c.render();
  }

  async function version(codia) {
    const V = c.veh(), m = (V.lista || []).find((x) => x.codia === +codia);
    if (!m || (V.cargando && V.sel === m)) return;
    // Al reintentar el precio de la misma versión, la foto que ya está se conserva.
    const otra = V.sel !== m;
    Object.assign(V, { sel: m, precios: null, cero: null, anio: '', errorPrecios: '', cargando: true }, otra ? { foto: '', fotoCargando: true } : {});
    c.render();
    if (otra) traerFoto(V, m);
    try {
      const [precios, cero] = await Promise.all([
        c.api.una(`/models/${m.codia}/prices/`),
        m.tiene0km ? c.api.una(`/models/${m.codia}/list_price`) : Promise.resolve(null),
      ]);
      if (c.veh() !== V || V.sel !== m) return;
      Object.assign(V, { precios, cero });
      // Con un año elegido, ese; sin año, el 0km o el usado más nuevo.
      const filas = filasDePrecio(V);
      V.anio = V.fab ? (filas.some(([k]) => k === V.fab) ? V.fab : '') : filas[0]?.[0] || '';
    } catch (e) { if (c.veh() !== V || V.sel !== m) return; V.errorPrecios = falla(e); }
    V.cargando = false; c.render();
  }

  return {
    marcas, buscar,
    async accion(act, b) {
      const v = b.dataset.v, V = c.veh();
      if (act === 'vh-marca') await marca(v);
      else if (act === 'vh-grupo') await grupo(v);
      else if (act === 'vh-fab') fab(v);
      else if (act === 'vh-version') await version(v);
      else if (act === 'vh-precio') { V.anio = v; c.render(); }
      else if (act === 'vh-marcas') { V.marcasError = ''; await marcas(); }
      else if (act === 'vh-reintentar' && V.sel) await version(V.sel.codia);
      else if (act === 'vh-limpiar') c.limpiar();
    },
  };
}

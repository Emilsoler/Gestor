-- Checklist de documentos de cada solicitud (pedido de la persona del 18/12/2026): la Mutual ve, al llegar una solicitud,
-- qué documentos se adjuntaron y cuáles faltan, con ✅ / ❌.
--
-- Dos fuentes, que se muestran juntas:
--   * `checklist`: lo que tildó la propia agencia en su lista (hoy no se guardaba). Es solo lo que ella dice haber subido.
--   * `verificacion`: lo que Claude vio al leer los archivos (botón «Verificar con Claude» del panel): por cada archivo, qué
--     documentos contiene (DNI, servicio, recibos…). Se guarda solo la clasificación, no el contenido de los documentos.
-- La Mutual no puede escribir estas columnas por la API (solo puede cambiar `estado` y `nota`, ver 0027): las escriben
-- únicamente la función de las agencias (checklist) y la de lectura de documentos (verificacion), con la clave de servicio.
-- Las agencias no las ven: agencia_solicitud y agencia_solicitudes eligen sus columnas una por una.

alter table public.solicitudes_credito
  add column checklist jsonb,
  add column verificacion jsonb;

comment on column public.solicitudes_credito.checklist is
  'Lo que la agencia tildó en su lista antes de enviar: {dni: true, servicio: false, ing0: true, …}. null: la solicitud es anterior o no la mandó una agencia.';
comment on column public.solicitudes_credito.verificacion is
  'Lo que Claude vio al leer los archivos: {momento, leidos, sin_leer, archivos: [{nombre, docs: [{clase, lado, cantidad}], nota}]}. Solo la clasificación, sin el contenido. null: nunca se verificó.';

-- La agencia deja su lista tildada mientras carga la solicitud (igual de estricta que agencia_archivo: solo el vendedor que
-- la cargó y solo mientras está «cargando»). Solo guarda claves cortas con true/false.
create or replace function public.agencia_checklist(p_user uuid, p_id uuid, p_chk jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare a public.agencias; v_vend uuid; s public.solicitudes_credito; v_limpio jsonb;
begin
  select * into a from public.agencia_de(p_user);
  if not found then raise exception 'sin acceso' using errcode = '42501'; end if;
  v_vend := public.vendedor_de(p_user);
  select * into s from public.solicitudes_credito where id = p_id and agencia_id = a.id and vendedor_id is not distinct from v_vend for update;
  if not found or s.estado <> 'cargando' then return jsonb_build_object('error', 'solicitud'); end if;
  if jsonb_typeof(p_chk) <> 'object' then return jsonb_build_object('error', 'formato'); end if;
  select coalesce(jsonb_object_agg(e.key, (e.value = 'true'::jsonb)), '{}'::jsonb) into v_limpio
    from jsonb_each(p_chk) e
   where length(e.key) <= 20 and jsonb_typeof(e.value) = 'boolean';
  perform set_config('gestor.autor', 'Agencia · ' || a.nombre, true);
  update public.solicitudes_credito set checklist = v_limpio where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- La verificación de Claude: solo la función de lectura de documentos, que antes comprobó que quien pide es de la Mutual.
create or replace function public.solicitud_verificar(p_id uuid, p_resultado jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if jsonb_typeof(p_resultado) <> 'object' then return jsonb_build_object('error', 'formato'); end if;
  perform set_config('gestor.autor', 'Claude', true);
  update public.solicitudes_credito set verificacion = p_resultado where id = p_id and estado <> 'cargando';
  if not found then return jsonb_build_object('error', 'solicitud'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.agencia_checklist(uuid, uuid, jsonb), public.solicitud_verificar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.agencia_checklist(uuid, uuid, jsonb), public.solicitud_verificar(uuid, jsonb) to service_role;

select gestor.sin_estadisticas();

-- «Link para el cliente» (pedido de la persona del 03/12/2026, a prueba solo en la cuenta «Emiliano Soler»): la agencia le
-- manda al cliente un enlace para que adjunte él su documentación. La atiende la función `docs-cliente` con la clave de
-- servicio; la tabla no tiene políticas ni permisos para la API. Del enlace se guarda solo el SHA-256 de su código.
alter table public.agencias add column link_cliente boolean not null default false;

create table public.pedidos_documentos (
  id           uuid primary key default gen_random_uuid(),
  agencia_id   uuid not null references public.agencias(id) on delete cascade,
  vendedor_id  uuid not null,
  cuit         text not null check (cuit ~ '^\d{11}$'),
  items        text[] not null,
  token_hash   text not null unique,
  estado       text not null default 'abierto' check (estado in ('abierto', 'enviado', 'anulado', 'usado')),
  intentos     int not null default 0,
  vence        timestamptz not null,
  consentimiento timestamptz,
  archivos     jsonb not null default '[]'::jsonb check (jsonb_typeof(archivos) = 'array'),
  solicitud_id uuid,
  generados    int not null default 1,
  generado     timestamptz not null default now(),
  creado       timestamptz not null default now()
);
create unique index pedidos_documentos_vigente on public.pedidos_documentos (vendedor_id, cuit) where estado <> 'usado';
alter table public.pedidos_documentos enable row level security;
revoke all on public.pedidos_documentos from public, anon, authenticated;

-- Crea el enlace o renueva el del mismo cliente (código nuevo, 48 horas, conserva lo ya subido). Tope: 30 por agencia por día.
create function public.pedido_generar(p_agencia uuid, p_vendedor uuid, p_cuit text, p_items text[], p_hash text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare n int; v public.pedidos_documentos;
begin
  perform pg_advisory_xact_lock(hashtext('pedido-doc:' || p_agencia::text));
  select coalesce(sum(case when generado > now() - interval '1 day' then generados else 0 end), 0) into n
    from public.pedidos_documentos where agencia_id = p_agencia;
  if n >= 30 then return jsonb_build_object('error', 'tope'); end if;
  update public.pedidos_documentos
     set token_hash = p_hash, items = p_items, estado = 'abierto', intentos = 0, vence = now() + interval '48 hours',
         generados = case when generado > now() - interval '1 day' then generados + 1 else 1 end, generado = now()
   where vendedor_id = p_vendedor and cuit = p_cuit and estado <> 'usado'
  returning * into v;
  if not found then
    insert into public.pedidos_documentos (agencia_id, vendedor_id, cuit, items, token_hash, vence)
    values (p_agencia, p_vendedor, p_cuit, p_items, p_hash, now() + interval '48 hours') returning * into v;
  end if;
  return to_jsonb(v) - 'token_hash';
end $$;

-- El cliente entra: el enlace vigente y los 3 últimos números de su documento. A los 5 errores el enlace se traba.
create function public.pedido_abrir(p_hash text, p_clave text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v public.pedidos_documentos; a public.agencias; doc text;
begin
  select * into v from public.pedidos_documentos where token_hash = p_hash for update;
  if not found or v.estado in ('anulado', 'usado') or v.vence < now() then return jsonb_build_object('error', 'enlace'); end if;
  select * into a from public.agencias where id = v.agencia_id and activa and link_cliente;
  if not found then return jsonb_build_object('error', 'enlace'); end if;
  if v.estado = 'enviado' then return jsonb_build_object('error', 'enviado'); end if;
  if v.intentos >= 5 then return jsonb_build_object('error', 'trabado'); end if;
  -- Persona: las 8 cifras del medio del CUIL son el DNI. Empresa: el CUIT entero.
  doc := case when v.cuit ~ '^3[034]' then v.cuit else substr(v.cuit, 3, 8) end;
  if coalesce(p_clave, '') <> right(doc, 3) then
    update public.pedidos_documentos set intentos = intentos + 1 where id = v.id;
    return jsonb_build_object('error', case when v.intentos >= 4 then 'trabado' else 'clave' end);
  end if;
  return (to_jsonb(v) - 'token_hash') || jsonb_build_object('agencia', a.nombre);
end $$;

create function public.pedido_archivo(p_id uuid, p_archivo jsonb) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.pedidos_documentos
     set archivos = archivos || jsonb_build_array(p_archivo || jsonb_build_object('subido', now())),
         consentimiento = coalesce(consentimiento, now())
   where id = p_id and estado = 'abierto' and vence > now() and jsonb_array_length(archivos) < 20;
  return found;
end $$;

-- Pasa lo que subió el cliente a la solicitud ya armada por ese mismo vendedor para ese mismo CUIT.
create function public.pedido_adjuntar(p_vendedor uuid, p_solicitud uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare s public.solicitudes_credito; v public.pedidos_documentos; a public.agencias; lugar int; sumar jsonb;
begin
  select * into s from public.solicitudes_credito
   where id = p_solicitud and vendedor_id = p_vendedor and estado in ('cargando', 'pendiente', 'en_analisis') for update;
  if not found then return jsonb_build_object('error', 'solicitud'); end if;
  select * into v from public.pedidos_documentos where vendedor_id = p_vendedor and cuit = s.cuit and estado <> 'usado' for update;
  if not found or jsonb_array_length(v.archivos) = 0 then return jsonb_build_object('sumados', 0); end if;
  lugar := greatest(40 - jsonb_array_length(s.archivos), 0);
  if jsonb_array_length(v.archivos) > lugar then return jsonb_build_object('error', 'cantidad'); end if;
  select jsonb_agg(e) into sumar from jsonb_array_elements(v.archivos) e;
  select * into a from public.agencias where id = s.agencia_id;
  perform set_config('gestor.autor', 'Agencia · ' || a.nombre, true);
  update public.solicitudes_credito set archivos = archivos || sumar where id = s.id;
  update public.pedidos_documentos set estado = 'usado', solicitud_id = s.id, archivos = '[]'::jsonb where id = v.id;
  return jsonb_build_object('sumados', jsonb_array_length(sumar));
end $$;

revoke all on function public.pedido_generar(uuid, uuid, text, text[], text), public.pedido_abrir(text, text),
  public.pedido_archivo(uuid, jsonb), public.pedido_adjuntar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.pedido_generar(uuid, uuid, text, text[], text), public.pedido_abrir(text, text),
  public.pedido_archivo(uuid, jsonb), public.pedido_adjuntar(uuid, uuid) to service_role;

select gestor.sin_estadisticas();

-- A prueba: solo la cuenta de la persona.
select set_config('gestor.autor', 'Claude', true);
update public.agencias set link_cliente = true where email = 'emiliano_soler@hotmail.com';

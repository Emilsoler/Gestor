-- Avisos al celular de la agencia (pedido de la persona del 03/12/2026): cuando la Mutual pasa una solicitud a revisión,
-- la aprueba o la rechaza, al vendedor que la mandó le llega una notificación (Web Push, como la de la Mutual).
--
--   avisos_push_agencia  los celulares de los vendedores que tocaron «Activar avisos» en el cotizador. Aparte de
--                        avisos_push (los de la Mutual) para que un aviso de una nunca le llegue a la otra.
--   avisos_solicitud     el último estado avisado de cada solicitud: el panel pide el aviso después de cambiar el
--                        estado, y así un doble toque, o dos personas de la Mutual a la vez, no mandan dos iguales.
--
-- Las dos las usa solo la función `agencias`, con la clave de servicio: sin políticas ni permisos para la API.

create table public.avisos_push_agencia (
  id          bigint generated always as identity primary key,
  vendedor_id uuid not null references public.agencia_vendedores (id) on delete cascade,
  endpoint    text not null unique check (length(endpoint) between 20 and 2000),
  p256dh      text not null check (length(p256dh) between 20 and 200),
  auth        text not null check (length(auth) between 10 and 100),
  agente      text not null default '' check (length(agente) <= 300),
  creado      timestamptz not null default now()
);
create index avisos_push_agencia_vendedor_idx on public.avisos_push_agencia (vendedor_id);
comment on table public.avisos_push_agencia is
  'Celulares de los vendedores de las agencias que activaron los avisos de sus solicitudes (Web Push). Solo la función `agencias` los lee.';

create table public.avisos_solicitud (
  solicitud_id uuid primary key references public.solicitudes_credito (id) on delete cascade,
  estado       text not null check (estado in ('en_analisis', 'aprobada', 'rechazada')),
  momento      timestamptz not null default now()
);
comment on table public.avisos_solicitud is
  'Último estado de cada solicitud que ya se le avisó a la agencia (para no repetir el aviso). Solo la función `agencias`.';

alter table public.avisos_push_agencia enable row level security;
alter table public.avisos_solicitud enable row level security;
revoke all on public.avisos_push_agencia, public.avisos_solicitud from public, anon, authenticated;
grant all on public.avisos_push_agencia, public.avisos_solicitud to service_role;
grant usage, select on all sequences in schema public to service_role;

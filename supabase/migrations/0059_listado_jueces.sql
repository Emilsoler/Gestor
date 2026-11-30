-- Listado de Juzgados de Paz (pedido de la persona del 29/11/2026).
--
-- El gestor tiene la tarjeta «Jueces de Paz». El listado es el PDF del Poder Judicial que la persona tiene en Drive; trae
-- celulares y correos (algunos personales), así que no va al repositorio (es público): vive acá, en una sola fila que solo
-- leen y reemplazan los miembros. La app la carga desde un archivo («Cargar listado»). No entra en `gestor.cambios`
-- (sin `auditar`): es una copia de un documento externo, que se reemplaza entera.
create table public.listado_jueces (
  id              integer primary key default 1 check (id = 1),
  fuente          text not null default '',
  entradas        jsonb not null default '[]' check (jsonb_typeof(entradas) = 'array' and length(entradas::text) <= 1000000),
  rev             bigint not null default 0,
  actualizado     timestamptz not null default now(),
  actualizado_por text not null default ''
);
comment on table public.listado_jueces is
  'Listado de Juzgados de Paz de Córdoba (una sola fila). `entradas`: [{n: localidad, d: departamento, t: datos tal como figuran, r: solo remisión «ver…»}].';

create trigger sello before insert or update on public.listado_jueces for each row execute function gestor.tg_sello();

alter table public.listado_jueces enable row level security;
create policy solo_miembros on public.listado_jueces for all to authenticated
  using ((select public.es_miembro())) with check ((select public.es_miembro()));
revoke all on public.listado_jueces from public, anon, authenticated;
grant select, insert, update on public.listado_jueces to authenticated;
grant all on public.listado_jueces to service_role;

select gestor.sin_estadisticas();

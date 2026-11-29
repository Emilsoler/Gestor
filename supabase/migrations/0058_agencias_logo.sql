-- Logo de cada agencia (pedido de la persona del 29/11/2026): se ve como «foto de perfil» en el encabezado de su cotizador.
-- Lo carga solo la Mutual desde el panel máster; las agencias no suben nada.
--
-- Va en una tabla aparte, sin políticas ni permisos para la API (como las del chat): ni una agencia ni una cuenta del
-- gestor la leen o la escriben directo. Solo la función `agencias`, con la clave de servicio: a cada agencia le da el
-- suyo y a la Mutual (miembros y cuentas máster) le deja verlos y cambiarlos. Aparte de public.agencias, además, para que
-- las imágenes no engorden el historial ni cada lectura del panel.
create table public.agencia_logos (
  agencia_id      uuid primary key references public.agencias (id) on delete cascade,
  -- Solo una imagen PNG o JPG metida en el texto (nunca una dirección de internet ni un SVG), de hasta 200 KB.
  logo            text not null check (length(logo) <= 280000 and logo ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$'),
  actualizado     timestamptz not null default now(),
  actualizado_por text not null default '' check (length(actualizado_por) <= 200)
);
alter table public.agencia_logos enable row level security;
revoke all on public.agencia_logos from public, anon, authenticated;
grant all on public.agencia_logos to service_role;
comment on table public.agencia_logos is 'Logo de cada agencia. Sin acceso por la API: solo la función agencias (clave de servicio).';

alter table public.agencia_logos
  alter column agencia_id set statistics 0,
  alter column logo set statistics 0,
  alter column actualizado set statistics 0,
  alter column actualizado_por set statistics 0;

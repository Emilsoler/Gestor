-- Pedido de la persona (30/11/2026): toda agencia nueva tiene las mismas funciones que las demás. La «Simulación rápida»
-- (0036) venía apagada, y las dadas de alta después del 25/11 quedaban sin ella. Desde ahora viene encendida, en su
-- versión básica (`simulacion_completa` sigue en false, 0050). `todos_los_anios` y `ver_precios` no cambian.
alter table public.agencias alter column simulacion_rapida set default true;
select set_config('gestor.autor', 'Claude', true);
update public.agencias set simulacion_rapida = true where simulacion_rapida = false;

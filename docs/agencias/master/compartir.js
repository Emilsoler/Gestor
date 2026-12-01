// La cotización de «Vehículos» para mandar por WhatsApp (pedido de la persona). Sale de la app, así que no lleva el precio
// de InfoAuto ni el porcentaje: el monto va redondeado hacia abajo y las cuotas son las de ese monto.

/** El monto que se puede mostrar afuera: con el tope y el redondeo hacia abajo de Parámetros (como `montoMaximo`). */
export function montoParaCompartir(capital, a) {
  const paso = Math.max(1, Number(a?.redondeo) || 1), tope = Number(a?.monto_maximo) || 0;
  const m = Math.floor((tope > 0 ? Math.min(capital, tope) : capital) / paso) * paso;
  return m > 0 && m >= (Number(a?.monto_minimo) || 0) ? m : 0;
}

// Los PDF en papel común que salen con los contratos de prenda, cada uno en su archivo (pedido de la persona, 23/12/2026; antes
// casi todo iba al final del PDF de los contratos, que ahora lleva solo los contratos, para imprimir sobre el papel oficial):
//   1. «Solicitud y recibo»: solicitud de ayuda económica, recibo, constancia de ARCA de la Mutual y hoja interna (gastos, socio, CBU).
//   2. «Hoja a continuacion y anexo»: hoja a continuación del contrato y anexo para salvar correcciones.
import { armarRecibo } from './recibo.js?v=20261218a';
import { agregarHojas, agregarConstancia } from './anexos.js?v=20261223b';
import { agregarHojaInterna } from './interna.js?v=20261218a';

/** `p`: los datos de la pantalla de revisión; `constancia`: los bytes de cargarConstancia(). Devuelve [{etiqueta, bytes}]. */
export async function armarAcompanan(p, firmantes, constancia) {
  return [
    { etiqueta: 'Solicitud y recibo', bytes: await agregarHojaInterna(await agregarConstancia(await armarRecibo(p), constancia), p) },
    { etiqueta: 'Hoja a continuacion y anexo', bytes: await agregarHojas(null, p, firmantes) },
  ];
}

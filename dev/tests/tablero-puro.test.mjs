// Las cuentas del «Resumen» de Estadísticas (sin stack ni navegador): node --test dev/tests/tablero-puro.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularTablero, variacion, colorCalor, localAr } from '../../docs/agencias/master/tablero.js';

test('resumen: cifras, qué hacer hoy, ranking y hora pico', () => {
const ahora=Date.parse('2026-12-06T15:00:00Z'), D=864e5, H=36e5;
const ags=[{id:'a',nombre:'Autos del Sur',activa:true},{id:'b',nombre:'Bell Motors',activa:true},{id:'c',nombre:'Pablo Cars',activa:true},{id:'p',nombre:'Pausada',activa:false}];
const cot=[],sol=[];
// a: 25 cotizaciones sin pedidos en 30 d (martes 17-19 AR = 20-22 UTC)
for(let i=0;i<25;i++) cot.push({momento:new Date(Date.parse('2026-12-01T20:30:00Z')-i*7*D/ 2*0 - (i%3)*D*0).toISOString(),agencia_id:'a'});
// b: 10 cotizaciones, 4 solicitudes (2 aprobadas 1M y 2M), 1 pendiente hace 2 días
for(let i=0;i<10;i++) cot.push({momento:new Date(ahora-(i+1)*D).toISOString(),agencia_id:'b'});
sol.push({momento:new Date(ahora-3*D).toISOString(),agencia_id:'b',estado:'aprobada',monto:1e6},{momento:new Date(ahora-4*D).toISOString(),agencia_id:'b',estado:'aprobada',monto:2e6},{momento:new Date(ahora-2*D).toISOString(),agencia_id:'b',estado:'pendiente',monto:5e5},{momento:new Date(ahora-5*D).toISOString(),agencia_id:'b',estado:'rechazada',monto:1e6},{momento:new Date(ahora-1*D).toISOString(),agencia_id:'zz',estado:'aprobada',monto:9e9});
// período anterior de b: 1 aprobada de 1M, 5 cotizaciones
sol.push({momento:new Date(ahora-40*D).toISOString(),agencia_id:'b',estado:'aprobada',monto:1e6});
for(let i=0;i<5;i++) cot.push({momento:new Date(ahora-(35+i)*D).toISOString(),agencia_id:'b'});
const T=calcularTablero({cotizaciones:cot,solicitudes:sol},ags,30,ahora);
assert.equal(T.kpis.monto.valor,3e6); assert.equal(T.kpis.monto.antes,1e6);
assert.equal(T.kpis.cotizaciones.valor,35); assert.equal(T.kpis.cotizaciones.antes,5);
assert.equal(T.kpis.solicitudes.valor,4);
assert.equal(T.kpis.activas.valor,2); assert.equal(T.kpis.activas.de,3); assert.equal(T.kpis.activas.quietas,1);
assert.equal(T.kpis.monto.serie.reduce((a,b)=>a+b,0),3e6);
assert.deepEqual(T.tareas.map(x=>x.tipo),['espera','sin_pedidos','quietas']);
assert.match(T.tareas[1].texto,/Autos del Sur cotizó 25 veces/);
assert.equal(T.ranking[0].id,'b'); assert.equal(T.ranking.length,1);
assert.deepEqual(localAr(Date.parse('2026-12-01T20:30:00Z')),{dia:1,hora:17}); // martes 17:30
assert.equal(T.pico.dia,1); assert.equal(T.pico.bloque,4); assert.equal(T.pico.n,25);
assert.equal(variacion(3,1).texto,'▲ 200 % más que antes'); assert.equal(variacion(1,2).clase,'baja'); assert.equal(variacion(5,null).texto,'Desde siempre');
const S=calcularTablero({cotizaciones:cot,solicitudes:sol},ags,null,ahora); assert.equal(S.kpis.monto.antes,null); assert.equal(S.kpis.monto.valor,4e6);
assert.equal(colorCalor(0),'#fae270'); assert.equal(colorCalor(1),'#d62820');
const vacio=calcularTablero({cotizaciones:[],solicitudes:[]},ags,30,ahora); assert.equal(vacio.hay,false);
});

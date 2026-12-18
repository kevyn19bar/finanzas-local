import test from 'node:test';
import assert from 'node:assert/strict';
import { parsearNotificacionBancaria } from '../src/utils/notificacionParser.js';
import { calcularRendimientoDiarioEA } from '../src/utils/inversionesService.js';

test('Parser: Nomina Bancolombia -> INGRESO con fecha real', () => {
  const msg = 'Bancolombia: Recibiste un pago por $1,673,935.00 de DIGITAL PROFIT a tu cuenta AHORROS, el 18:57 a las 26/11/2026.';
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'INGRESO');
  assert.equal(res.monto, 1673935);
  assert.equal(res.banco, 'Bancolombia');
  assert.equal(res.fecha_hora, '2026-11-26T18:57:00-05:00');
});

test('Parser: Retiro cajero Bancolombia -> TRANSFERENCIA a EFECTIVO', () => {
  const msg = 'Bancolombia: Retiraste $1.200.000,00 en DIVERPLZA_3 de tu T.Deb **5027 el 28/11/2026 a las 13:11.';
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'TRANSFERENCIA');
  assert.equal(res.monto, 1200000);
  assert.equal(res.ultimos_4, '5027');
  assert.equal(res.destino_tipo, 'EFECTIVO');
});

test('Parser: Bre-B a llave propia -> TRANSFERENCIA a Nu', () => {
  const msg = 'Bancolombia: KEVYN, transferiste $250,000.00 a la llave @xma291 desde tu cuenta *3272 a KEVYN STEVEN BARAJAS el 28/11/26 a las 15:33. Con Bre-b es de una y gratis.';
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'TRANSFERENCIA');
  assert.equal(res.monto, 250000);
  assert.equal(res.ultimos_4, '3272');
  assert.equal(res.destino_hint, 'Nu');
});

test('Parser: Recarga TuLlave por Nequi -> GASTO tomando Total $42.830', () => {
  const msg = '¡Transacción exitosa!\nTipo de transacción\ttullave\nFecha y hora\t29/11/2026 - 10:00 a.m\nMétodo de pago\tNequi *****7922\nValor de la recarga\t$42.600\nComisión de Maas\t$230\nTotal\t$42.830';
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'GASTO');
  assert.equal(res.monto, 42830);
  assert.equal(res.ultimos_4, '7922');
  assert.equal(res.banco, 'Nequi');
  assert.equal(res.categoria_hint, 'Transporte');
});

test('Parser: Bre-B sin separador de miles ($84600.00) -> GASTO exacto', () => {
  const msg = 'Alertas y Notificaciones - ¡Listo! Todo salió bien con tus movimientos Bancolombia: KEVYN, transferiste $84600.00 a la llave @comercio desde tu cuenta *3272 a TIENDA LOCAL el 01/12/26 a las 20:30.';
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'GASTO');
  assert.equal(res.monto, 84600);
  assert.equal(res.ultimos_4, '3272');
});

test('Parser: Davipay Tarjeta Credito Nu -> GASTO en CREDITO Nu', () => {
  const msg = `Davipay Hola, Kevyn Barajas Ha realizado una transacción en COLOMBIA TELECOMUNICACIONES S.A. E.S.P TRANSACCIÓN ACEPTADA $71,925.00 COP Referencia Davipay 397374024 Fecha y hora transacción 04/12/2026 09:38 AM Medio de pago Crédito Mastercard Banco NU PAGAMENTOS SA Estado Aceptada Subtotal $71,925.00 COP IVA $0.00 COP`;
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'GASTO');
  assert.equal(res.monto, 71925);
  assert.equal(res.banco, 'Nu');
  assert.equal(res.tipo_cuenta_hint, 'CREDITO');
  assert.equal(parsearNotificacionBancaria('Davipay TRANSACCIÓN RECHAZADA $71,925.00 COP Estado Rechazada'), null);
});

test('Parser: MacroDroid text/plain Nubank compra aprobada tarjeta 3897', () => {
  const msg = `APP: Nubank
TITULO: Compra aprobada por $15.000,00
TEXTO: Tu compra en INV FW por $15.000,00 con tu tarjeta terminada en 3897 ha sido APROBADA.
EXTRA: {not_text_big}`;
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'GASTO');
  assert.equal(res.monto, 15000);
  assert.equal(res.banco, 'Nu');
  assert.equal(res.ultimos_4, '3897');
  assert.equal(res.descripcion, 'INV FW');
});

test('Parser: MacroDroid text/plain Gmail Bancolombia Bre-B con saltos de linea', () => {
  const msg = `APP: Gmail
TITULO: alertasynotificaciones
TEXTO: Alertas y Notificaciones
EXTRA: Alertas y Notificaciones
¡Listo!
Todo salió bien con tus movimientos
Bancolombia: KEVYN, transferiste $15,000.00 a la llave @3242259416 des-
de tu cuenta *3272 a YENIFER AMADOR el 11/12/26 a las 13:00. Con Bre-b es de una y gratis.`;
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'GASTO');
  assert.equal(res.monto, 15000);
  assert.equal(res.banco, 'Bancolombia');
  assert.equal(res.ultimos_4, '3272');
  assert.equal(res.descripcion, 'Pago Bre-B a YENIFER AMADOR');
  assert.equal(res.fecha_hora, '2026-12-11T13:00:00-05:00');
});

test('Parser: MacroDroid Enviaste limpia {not_text} y detecta banco desde APP', () => {
  const msg = `APP: Nubank
TITULO: Enviaste $19.000,00
TEXTO: Enviaste $19.000,00 a JUAN PEREZ {not_text}
EXTRA:`;
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'GASTO');
  assert.equal(res.monto, 19000);
  assert.equal(res.banco, 'Nu');
  assert.equal(res.descripcion, 'Envío a JUAN PEREZ');
});

test('Parser: Gmail promocional sin banco ni tarjeta es ignorado', () => {
  const msg = `APP: Gmail
TITULO: Rappi Promociones
TEXTO: Aprovecha $15.000 de descuento hoy
EXTRA:`;
  assert.equal(parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' }), null);
});

test('Parser: Bancos de Colombia (Falabella, Uala, Banco de Bogota) y cuenta personalizada dinamica', () => {
  const falabella = parsearNotificacionBancaria('APP: Banco Falabella\nTITULO: Compra aprobada\nTEXTO: Compra en HOMECENTER por $89.900');
  assert.equal(falabella.banco, 'Falabella');
  assert.equal(falabella.monto, 89900);

  const uala = parsearNotificacionBancaria('APP: Ualá\nTITULO: Pagaste $24.500\nTEXTO: Pagaste $24.500 en FARMATODO');
  assert.equal(uala.banco, 'Uala');
  assert.equal(uala.monto, 24500);

  const bogota = parsearNotificacionBancaria('APP: Gmail\nTITULO: Banco de Bogotá\nTEXTO: Banco de Bogotá informa compra por $50.000 en RAPPI');
  assert.equal(bogota.banco, 'Bogota');
  assert.equal(bogota.monto, 50000);

  // Cuenta personalizada que NO está en la lista estática, detectada dinámicamente por cuentasNombres
  const custom = parsearNotificacionBancaria(
    'APP: Coopcentral\nTITULO: Compra exitosa\nTEXTO: Compra por $32.000 en TIENDA',
    { cuentasNombres: ['Bancolombia', 'Coopcentral'] }
  );
  assert.equal(custom.banco, 'Coopcentral');
  assert.equal(custom.monto, 32000);
});

test('Parser: Nequi ingreso sin signo $ ("BRANDON RESTREPO te envió 15500, ¡lo mejor!")', () => {
  const msg = `APP: Nequi Colombia
TITULO: Envío
TEXTO: BRANDON RESTREPO te envió 15500, ¡lo mejor!
EXTRA:`;
  const res = parsearNotificacionBancaria(msg, { nombreUsuario: 'Kevyn' });
  assert.equal(res.tipo, 'INGRESO');
  assert.equal(res.monto, 15500);
  assert.equal(res.banco, 'Nequi');
  assert.equal(res.descripcion, 'Pago de BRANDON RESTREPO');

  const msg500 = `APP: Nequi Colombia
TITULO: Envío
TEXTO: DANIEL CAMACHO te envió 500, ¡lo mejor!
EXTRA:`;
  const res500 = parsearNotificacionBancaria(msg500, { nombreUsuario: 'Kevyn' });
  assert.equal(res500.tipo, 'INGRESO');
  assert.equal(res500.monto, 500);
  assert.equal(res500.banco, 'Nequi');
  assert.equal(res500.descripcion, 'Pago de DANIEL CAMACHO');

  // SMS OTP no bancario desde Mensajes debe ser ignorado
  const smsOtp = `APP: Mensajes
TITULO: 85432
TEXTO: Tu codigo de verificacion es de 482910
EXTRA:`;
  assert.equal(parsearNotificacionBancaria(smsOtp, { nombreUsuario: 'Kevyn' }), null);
});

test('Inversiones: calcularRendimientoDiarioEA calcula Cajita Nu 9.25% EA y retencion', () => {
  const sinRet = calcularRendimientoDiarioEA(50000, 9.25, 5, 0);
  assert.ok(sinRet.saldoFinal > 50055 && sinRet.saldoFinal < 50070);
  const conRet = calcularRendimientoDiarioEA(50000, 9.25, 5, 7);
  assert.ok(conRet.rendimientoNeto < sinRet.rendimientoNeto);
  const anual = calcularRendimientoDiarioEA(50000, 9.25, 365, 0);
  assert.equal(anual.saldoFinal, 54625);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/server.js';

test('Finanzas Local SQLite: cuentas, transacciones ACID, MacroDroid gasto rápido, notificaciones con idempotencia y resumen diario', async () => {
  const app = await buildApp({ dbPath: ':memory:', logger: false });

  try {
    // 1. Health check
    const health = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().mode, 'local-sqlite');

    // 2. Resumen inicial con semilla (Efectivo + categorías)
    const resIni = await app.inject({ method: 'GET', url: '/api/finanzas/resumen' });
    assert.equal(resIni.statusCode, 200);
    const bodyIni = resIni.json();
    assert.ok(bodyIni.cuentas.length >= 1);
    assert.ok(bodyIni.categorias.length >= 5);
    const efectivo = bodyIni.cuentas.find((c) => c.tipo_cuenta === 'EFECTIVO');
    assert.ok(efectivo);

    // 3. Crear cuenta Débito Bancolombia con últimos 4 dígitos
    const cBanRes = await app.inject({
      method: 'POST',
      url: '/api/finanzas/cuentas',
      payload: { nombre: 'Bancolombia Ahorros', tipo_cuenta: 'DEBITO', saldo_inicial: 500000, ultimos_4: '7241' },
    });
    assert.equal(cBanRes.statusCode, 201);
    const cBan = cBanRes.json();
    assert.equal(cBan.saldo_actual, 500000);

    // 4. MacroDroid Gasto Rápido en Efectivo (con idempotencia)
    const gr1 = await app.inject({
      method: 'POST',
      url: '/api/finanzas/macrodroid/gasto-rapido',
      payload: { monto: 12000, descripcion: 'Almuerzo corrientazo', cuenta: 'EFECTIVO', idempotency_key: 'md-test-1' },
    });
    assert.equal(gr1.statusCode, 201);
    assert.equal(gr1.json().duplicada, false);
    assert.ok(gr1.json().mensaje_notificacion.includes('Almuerzo corrientazo'));

    // Repetición idempotente no debe descontar dos veces
    const grDup = await app.inject({
      method: 'POST',
      url: '/api/finanzas/macrodroid/gasto-rapido',
      payload: { monto: 12000, descripcion: 'Almuerzo corrientazo', cuenta: 'EFECTIVO', idempotency_key: 'md-test-1' },
    });
    assert.equal(grDup.statusCode, 200);
    assert.equal(grDup.json().duplicada, true);

    // 5. MacroDroid Importar Notificación Bancaria (Bancolombia) + idempotencia automática
    const textoBanco = 'Bancolombia le informa Compra por $35.000 en D1 TIENDAS con su T.Deb *7241. 09/12/2026 14:30';
    const imp1 = await app.inject({
      method: 'POST',
      url: '/api/finanzas/importar-notificacion',
      payload: { texto: textoBanco, auto_registrar: true },
    });
    assert.equal(imp1.statusCode, 201);
    assert.equal(imp1.json().duplicada, false);

    const imp2 = await app.inject({
      method: 'POST',
      url: '/api/finanzas/importar-notificacion',
      payload: { texto: textoBanco, auto_registrar: true },
    });
    assert.equal(imp2.statusCode, 200);
    assert.equal(imp2.json().duplicada, true);

    // 6. Verificar saldos finales
    const resFin = await app.inject({ method: 'GET', url: '/api/finanzas/resumen' });
    const cuentasFin = resFin.json().cuentas;
    const banFin = cuentasFin.find((c) => c.id === cBan.id);
    const efFin = cuentasFin.find((c) => c.id === efectivo.id);
    assert.equal(banFin.saldo_actual, 465000);
    assert.equal(efFin.saldo_actual, -12000);

    // 7. MacroDroid Resumen Diario
    const diario = await app.inject({ method: 'GET', url: '/api/finanzas/macrodroid/resumen-diario' });
    assert.equal(diario.statusCode, 200);
    assert.ok(diario.json().texto_notificacion.includes('Liquidez:'));

    // 8. Exportar y reimportar backup JSON
    const exp = await app.inject({ method: 'GET', url: '/api/finanzas/backup/export' });
    assert.equal(exp.statusCode, 200);
    const backup = exp.json();
    assert.equal(backup.cuentas_metodo.length, 2);

    const impBackup = await app.inject({
      method: 'POST',
      url: '/api/finanzas/backup/import',
      payload: backup,
    });
    assert.equal(impBackup.statusCode, 200);
    assert.equal(impBackup.json().ok, true);

    // 9. MacroDroid text/plain con las 5 cuentas reales sin confusión entre Nubank Débito (4723) y Nu Crédito (3897)
    const cNuCredRes = await app.inject({
      method: 'POST',
      url: '/api/finanzas/cuentas',
      payload: { nombre: 'Nu', tipo_cuenta: 'CREDITO', saldo_inicial: 0, cupo_total: 600000, ultimos_4: '3897' },
    });
    const cNuDebRes = await app.inject({
      method: 'POST',
      url: '/api/finanzas/cuentas',
      payload: { nombre: 'Nubank', tipo_cuenta: 'DEBITO', saldo_inicial: 100000, ultimos_4: '4723' },
    });
    const cNequiRes = await app.inject({
      method: 'POST',
      url: '/api/finanzas/cuentas',
      payload: { nombre: 'Nequi', tipo_cuenta: 'DEBITO', saldo_inicial: 50000, ultimos_4: '7167' },
    });
    const cPeopleRes = await app.inject({
      method: 'POST',
      url: '/api/finanzas/cuentas',
      payload: { nombre: 'Peoplepass', tipo_cuenta: 'DEBITO', saldo_inicial: 80000, ultimos_4: '7340' },
    });
    const cNuCred = cNuCredRes.json();
    const cNuDeb = cNuDebRes.json();
    const cNequi = cNequiRes.json();
    const cPeople = cPeopleRes.json();

    // Compra con tarjeta terminada en 3897 -> Nu (CREDITO)
    const impNuCred = await app.inject({
      method: 'POST',
      url: '/api/finanzas/importar-notificacion?auto_registrar=true',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      payload:
        'APP: Nubank\nTITULO: Compra aprobada por $15.000,00\nTEXTO: Tu compra en INV FW por $15.000,00 con tu tarjeta terminada en 3897 ha sido APROBADA.\nEXTRA: {not_text_big}',
    });
    assert.equal(impNuCred.statusCode, 201);
    assert.equal(impNuCred.json().transaccion.cuenta_id, cNuCred.id);
    assert.equal(impNuCred.json().transaccion.descripcion, 'INV FW');

    // Envío desde Nubank sin 4 dígitos -> Nubank (DEBITO 4723), NO Nu Crédito
    const impNuDeb = await app.inject({
      method: 'POST',
      url: '/api/finanzas/importar-notificacion?auto_registrar=true',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      payload: 'APP: Nubank\nTITULO: Enviaste $19.000,00\nTEXTO: Enviaste $19.000,00 a MARIA\nEXTRA:',
    });
    assert.equal(impNuDeb.statusCode, 201);
    assert.equal(impNuDeb.json().transaccion.cuenta_id, cNuDeb.id);

    // Peoplepass 7340 -> Peoplepass (DEBITO)
    const impPeople = await app.inject({
      method: 'POST',
      url: '/api/finanzas/importar-notificacion?auto_registrar=true',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      payload: 'APP: Peoplepass\nTITULO: Compra aprobada\nTEXTO: Compra en EXITO por $12.000 con tarjeta *7340\nEXTRA:',
    });
    assert.equal(impPeople.statusCode, 201);
    assert.equal(impPeople.json().transaccion.cuenta_id, cPeople.id);

    // Nequi 7167 -> Nequi (DEBITO)
    const impNequi = await app.inject({
      method: 'POST',
      url: '/api/finanzas/importar-notificacion?auto_registrar=true',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      payload: 'APP: Nequi\nTITULO: Pagaste $8.500\nTEXTO: Pagaste $8.500 en D1 desde Nequi *7167\nEXTRA:',
    });
    assert.equal(impNequi.statusCode, 201);
    assert.equal(impNequi.json().transaccion.cuenta_id, cNequi.id);

    // Gmail Bancolombia *3272 -> Bancolombia (DEBITO)
    const impGmail = await app.inject({
      method: 'POST',
      url: '/api/finanzas/importar-notificacion?auto_registrar=true',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      payload:
        'APP: Gmail\nTITULO: alertasynotificaciones\nTEXTO: Alertas y Notificaciones\nEXTRA: Alertas y Notificaciones\n¡Listo!\nBancolombia: KEVYN, transferiste $15,000.00 a la llave @3242259416 des-\nde tu cuenta *3272 a YENIFER AMADOR el 11/12/26 a las 13:00. Con Bre-b es de una y gratis.',
    });
    assert.equal(impGmail.statusCode, 201);
    assert.equal(impGmail.json().transaccion.cuenta_id, cBan.id);
    assert.equal(impGmail.json().transaccion.monto, 15000);
    assert.equal(impGmail.json().transaccion.descripcion, 'Pago Bre-B a YENIFER AMADOR');
  } finally {
    await app.close();
  }
});

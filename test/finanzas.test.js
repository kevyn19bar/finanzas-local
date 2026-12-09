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
  } finally {
    await app.close();
  }
});

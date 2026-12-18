import crypto from 'crypto';
import { partesHoyBogota, hoyBogotaISO } from '../utils/fechaBogota.js';
import { parsearNotificacionBancaria } from '../utils/notificacionParser.js';
import { capitalizarInversionesPendientes } from '../utils/inversionesService.js';
import { runInTransaction, getConfig, setConfig } from '../db/sqlite.js';

function mesAnioBogota(isoStr) {
  if (!isoStr) return null;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    anio: Number(map.year),
    mes: Number(map.month),
    dia: Number(map.day),
    fechaISO: `${map.year}-${map.month}-${map.day}`,
  };
}

export default async function finanzasRoutes(fastify) {
  const db = fastify.db;

  const formatoCOP = (val) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(val || 0);

  // Calcula delta de saldo según tipo de cuenta (EFECTIVO/DEBITO/INVERSION vs CREDITO)
  const calcularDeltaSaldo = (tipoCuenta, tipoTx, valor, rol = 'ORIGEN') => {
    const esCredito = tipoCuenta === 'CREDITO';
    if (tipoTx === 'TRANSFERENCIA') {
      if (rol === 'ORIGEN') return esCredito ? valor : -valor;
      return esCredito ? -valor : valor;
    }
    if (tipoTx === 'INGRESO') return esCredito ? -valor : valor;
    return esCredito ? valor : -valor;
  };

  // Verificación opcional de X-Webhook-Token para rutas MacroDroid (si el usuario activa protección)
  const validarWebhookSiAplica = (request, reply) => {
    const requireToken = getConfig(db, 'require_webhook_token', 'false') === 'true';
    const headerToken = request.headers['x-webhook-token'];
    const expected = getConfig(db, 'webhook_token', '');
    if (requireToken && (!headerToken || String(headerToken).trim() !== expected)) {
      reply.code(401).send({ error: 'X-Webhook-Token inválido o faltante' });
      return false;
    }
    return true;
  };

  // 0. CONFIGURACIÓN LOCAL + WEBHOOK TOKEN MACRODROID
  fastify.get('/config', async () => {
    let llaves = ['@xma291'];
    try {
      llaves = JSON.parse(getConfig(db, 'llaves_propias', '["@xma291"]'));
    } catch {
      llaves = ['@xma291'];
    }
    return {
      nombre_usuario: getConfig(db, 'nombre_usuario', 'Kevyn'),
      webhook_token: getConfig(db, 'webhook_token', ''),
      require_webhook_token: getConfig(db, 'require_webhook_token', 'false') === 'true',
      llaves_propias: llaves,
    };
  });

  fastify.put('/config', async (request) => {
    const { nombre_usuario, require_webhook_token, llaves_propias, regenerar_token } = request.body || {};
    if (nombre_usuario !== undefined) setConfig(db, 'nombre_usuario', String(nombre_usuario).trim() || 'Kevyn');
    if (require_webhook_token !== undefined) setConfig(db, 'require_webhook_token', require_webhook_token ? 'true' : 'false');
    if (Array.isArray(llaves_propias)) {
      const limpias = llaves_propias.map((l) => String(l).trim()).filter(Boolean);
      setConfig(db, 'llaves_propias', JSON.stringify(limpias));
    }
    if (regenerar_token) {
      setConfig(db, 'webhook_token', `fl_${crypto.randomBytes(20).toString('hex')}`);
    }
    return {
      ok: true,
      nombre_usuario: getConfig(db, 'nombre_usuario', 'Kevyn'),
      webhook_token: getConfig(db, 'webhook_token', ''),
      require_webhook_token: getConfig(db, 'require_webhook_token', 'false') === 'true',
      llaves_propias: JSON.parse(getConfig(db, 'llaves_propias', '["@xma291"]')),
    };
  });

  // 1. RESUMEN GENERAL + BALANCE MENSUAL + CONSUMO POR CATEGORÍA
  fastify.get('/resumen', async (request) => {
    const hoy = partesHoyBogota();
    const mes = Number(request.query.mes) || hoy.mes;
    const anio = Number(request.query.anio) || hoy.anio;

    try {
      capitalizarInversionesPendientes(db);
    } catch (err) {
      fastify.log.warn({ err: err.message }, 'No se pudo capitalizar inversiones');
    }

    const cuentas = db.prepare('SELECT * FROM cuentas_metodo ORDER BY id ASC').all();
    const categorias = db.prepare('SELECT * FROM categorias_finanzas ORDER BY tipo, nombre ASC').all();
    const todasTx = db
      .prepare(
        `SELECT t.*,
                c.nombre AS cuenta_nombre,
                cd.nombre AS cuenta_destino_nombre,
                cat.nombre AS categoria_nombre
         FROM transacciones t
         JOIN cuentas_metodo c ON t.cuenta_id = c.id
         LEFT JOIN cuentas_metodo cd ON t.cuenta_destino_id = cd.id
         LEFT JOIN categorias_finanzas cat ON t.categoria_id = cat.id
         ORDER BY t.fecha_hora DESC, t.id DESC`
      )
      .all();

    let totalIngresos = 0;
    let totalGastos = 0;
    const gastoPorCat = new Map();

    for (const tx of todasTx) {
      if (tx.es_ajuste) continue;
      const p = mesAnioBogota(tx.fecha_hora);
      if (!p || p.mes !== mes || p.anio !== anio) continue;
      const m = Number(tx.monto || 0);
      if (tx.tipo === 'INGRESO') totalIngresos += m;
      if (tx.tipo === 'GASTO') {
        totalGastos += m;
        if (tx.categoria_id) {
          gastoPorCat.set(tx.categoria_id, (gastoPorCat.get(tx.categoria_id) || 0) + m);
        }
      }
    }

    const consumo_categorias = categorias
      .filter((c) => c.tipo === 'GASTO')
      .map((c) => ({
        id: c.id,
        nombre: c.nombre,
        tipo: c.tipo,
        presupuesto_mensual: Number(c.presupuesto_mensual || 0),
        gastado_mes: Math.round((gastoPorCat.get(c.id) || 0) * 100) / 100,
      }))
      .sort((a, b) => b.gastado_mes - a.gastado_mes);

    return {
      cuentas,
      categorias,
      ultimas_transacciones: todasTx.slice(0, 50),
      balance_mensual: {
        ingresos: Math.round(totalIngresos * 100) / 100,
        gastos: Math.round(totalGastos * 100) / 100,
        flujo_neto: Math.round((totalIngresos - totalGastos) * 100) / 100,
      },
      consumo_categorias,
    };
  });

  // 2. CUENTAS CRUD
  fastify.post('/cuentas', async (request, reply) => {
    try {
      const {
        nombre,
        tipo_cuenta = 'DEBITO',
        saldo_inicial = 0,
        ultimos_4 = null,
        cupo_total = 0,
        dia_corte = null,
        dia_pago_limite = null,
        tasa_ea = 0,
        retencion_pct = 0,
      } = request.body || {};

      if (!nombre || !String(nombre).trim()) {
        return reply.code(400).send({ error: 'El nombre de la cuenta es obligatorio' });
      }
      const saldoNum = Math.round((Number(saldo_inicial) || 0) * 100) / 100;
      const digitos =
        tipo_cuenta === 'EFECTIVO' || tipo_cuenta === 'INVERSION'
          ? null
          : ultimos_4
          ? String(ultimos_4).replace(/\D/g, '').slice(-4) || null
          : null;
      const cupoNum = tipo_cuenta === 'CREDITO' ? Number(cupo_total || 0) : 0;
      const tasaEaNum = tipo_cuenta === 'INVERSION' ? Number(tasa_ea || 0) : 0;
      const retencionNum = tipo_cuenta === 'INVERSION' ? Number(retencion_pct || 0) : 0;
      const ultimaFechaRend = tipo_cuenta === 'INVERSION' ? hoyBogotaISO() : null;

      const info = db
        .prepare(
          `INSERT INTO cuentas_metodo (
             nombre, tipo_cuenta, saldo_inicial, saldo_actual, ultimos_4, cupo_total,
             dia_corte, dia_pago_limite, tasa_ea, retencion_pct, ultima_fecha_rendimiento
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(nombre).trim(),
          tipo_cuenta,
          saldoNum,
          saldoNum,
          digitos,
          cupoNum,
          tipo_cuenta === 'CREDITO' ? dia_corte || null : null,
          tipo_cuenta === 'CREDITO' ? dia_pago_limite || null : null,
          tasaEaNum,
          retencionNum,
          ultimaFechaRend
        );

      const creada = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(info.lastInsertRowid);
      return reply.code(201).send(creada);
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.put('/cuentas/:id', async (request, reply) => {
    try {
      const cuentaId = Number(request.params.id);
      const prev = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(cuentaId);
      if (!prev) return reply.code(404).send({ error: 'Cuenta no encontrada' });

      const { nombre, tipo_cuenta, ultimos_4, cupo_total, dia_corte, dia_pago_limite, tasa_ea, retencion_pct } =
        request.body || {};

      const tipoFinal = tipo_cuenta || prev.tipo_cuenta || 'DEBITO';
      const digitosFinal =
        tipoFinal === 'EFECTIVO' || tipoFinal === 'INVERSION'
          ? null
          : ultimos_4 !== undefined
          ? String(ultimos_4 || '').replace(/\D/g, '').slice(-4) || null
          : prev.ultimos_4;
      const cupoFinal = tipoFinal === 'CREDITO' ? Number(cupo_total ?? prev.cupo_total ?? 0) : 0;
      const corteFinal = tipoFinal === 'CREDITO' ? (dia_corte !== undefined ? dia_corte || null : prev.dia_corte) : null;
      const pagoFinal =
        tipoFinal === 'CREDITO' ? (dia_pago_limite !== undefined ? dia_pago_limite || null : prev.dia_pago_limite) : null;
      const tasaEaFinal = tipoFinal === 'INVERSION' ? Number(tasa_ea ?? prev.tasa_ea ?? 0) : 0;
      const retencionFinal = tipoFinal === 'INVERSION' ? Number(retencion_pct ?? prev.retencion_pct ?? 0) : 0;

      db.prepare(
        `UPDATE cuentas_metodo
         SET nombre = ?, tipo_cuenta = ?, ultimos_4 = ?, cupo_total = ?,
             dia_corte = ?, dia_pago_limite = ?, tasa_ea = ?, retencion_pct = ?
         WHERE id = ?`
      ).run(
        nombre ? String(nombre).trim() : prev.nombre,
        tipoFinal,
        digitosFinal,
        cupoFinal,
        corteFinal,
        pagoFinal,
        tasaEaFinal,
        retencionFinal,
        cuentaId
      );

      return db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(cuentaId);
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.delete('/cuentas/:id', async (request, reply) => {
    try {
      db.prepare('DELETE FROM cuentas_metodo WHERE id = ?').run(Number(request.params.id));
      return reply.code(204).send();
    } catch {
      return reply.code(400).send({ error: 'No se puede eliminar una cuenta que tiene movimientos asociados' });
    }
  });

  // 3. MICRO-AJUSTE / RECONCILIACIÓN
  fastify.post('/cuentas/:id/reconciliar', async (request, reply) => {
    const cuentaId = Number(request.params.id);
    const { saldo_real, delta, nota = '' } = request.body || {};

    try {
      const resultado = runInTransaction(db, () => {
        const cuenta = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(cuentaId);
        if (!cuenta) throw new Error('Cuenta no encontrada');

        const saldoActual = Number(cuenta.saldo_actual);
        let saldoFinalNum;
        if (delta !== undefined && delta !== null && delta !== '') {
          const deltaNum = Number(delta);
          if (!Number.isFinite(deltaNum)) throw new Error('Valor de micro-ajuste inválido');
          saldoFinalNum = Math.round((saldoActual + deltaNum) * 100) / 100;
        } else {
          const saldoRealNum = Number(saldo_real);
          if (!Number.isFinite(saldoRealNum)) throw new Error('Saldo real inválido');
          saldoFinalNum = Math.round(saldoRealNum * 100) / 100;
        }

        const diferencia = Math.round((saldoFinalNum - saldoActual) * 100) / 100;
        if (diferencia !== 0) {
          const tipo = diferencia > 0 ? 'INGRESO' : 'GASTO';
          const montoAbs = Math.abs(diferencia);

          let cat = db
            .prepare(`SELECT id FROM categorias_finanzas WHERE nombre = 'Micro-ajuste' AND tipo = ? LIMIT 1`)
            .get(tipo);
          if (!cat) {
            const ins = db.prepare(`INSERT INTO categorias_finanzas (nombre, tipo) VALUES ('Micro-ajuste', ?)`).run(tipo);
            cat = { id: ins.lastInsertRowid };
          }

          const descFinal =
            nota && String(nota).trim()
              ? `Micro-ajuste: ${String(nota).trim()}`
              : 'Micro-ajuste de saldo / comisión';

          db.prepare(
            `INSERT INTO transacciones (cuenta_id, categoria_id, monto, tipo, descripcion, es_ajuste, fecha_hora)
             VALUES (?, ?, ?, ?, ?, 1, ?)`
          ).run(cuentaId, cat.id, montoAbs, tipo, descFinal, new Date().toISOString());

          db.prepare('UPDATE cuentas_metodo SET saldo_actual = ? WHERE id = ?').run(saldoFinalNum, cuentaId);
        }

        return { ok: true, diferencia, saldo_actual: saldoFinalNum };
      });
      return resultado;
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  // 4. EXTRACTO POR CUENTA
  fastify.get('/cuentas/:id/extracto', async (request) => {
    const cuentaId = Number(request.params.id);
    const cuenta = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(cuentaId);
    const movs = db
      .prepare(
        `SELECT t.*,
                c.nombre AS cuenta_origen_nombre,
                cd.nombre AS cuenta_destino_nombre,
                cat.nombre AS categoria_nombre
         FROM transacciones t
         JOIN cuentas_metodo c ON t.cuenta_id = c.id
         LEFT JOIN cuentas_metodo cd ON t.cuenta_destino_id = cd.id
         LEFT JOIN categorias_finanzas cat ON t.categoria_id = cat.id
         WHERE t.cuenta_id = ? OR t.cuenta_destino_id = ?
         ORDER BY t.fecha_hora DESC, t.id DESC`
      )
      .all(cuentaId, cuentaId);

    const movimientos = movs.map((m) => {
      if (m.tipo === 'TRANSFERENCIA') {
        const esSalida = Number(m.cuenta_id) === cuentaId;
        return {
          ...m,
          sentido: esSalida ? 'SALIDA' : 'ENTRADA',
          etiqueta: esSalida
            ? `Transferencia enviada a ${m.cuenta_destino_nombre}`
            : `Transferencia recibida desde ${m.cuenta_origen_nombre}`,
        };
      }
      return {
        ...m,
        sentido: m.tipo === 'INGRESO' ? 'ENTRADA' : 'SALIDA',
        etiqueta: m.categoria_nombre || m.tipo,
      };
    });

    const total_entradas = movimientos.filter((m) => m.sentido === 'ENTRADA').reduce((a, m) => a + Number(m.monto), 0);
    const total_salidas = movimientos.filter((m) => m.sentido === 'SALIDA').reduce((a, m) => a + Number(m.monto), 0);

    return { cuenta, total_entradas, total_salidas, movimientos };
  });

  // 5. CATEGORÍAS
  fastify.post('/categorias', async (request, reply) => {
    const { nombre, tipo, presupuesto_mensual = 0 } = request.body || {};
    if (!nombre || !['INGRESO', 'GASTO'].includes(tipo)) {
      return reply.code(400).send({ error: 'Nombre y tipo (INGRESO|GASTO) requeridos' });
    }
    const info = db
      .prepare('INSERT INTO categorias_finanzas (nombre, tipo, presupuesto_mensual) VALUES (?, ?, ?)')
      .run(String(nombre).trim(), tipo, Number(presupuesto_mensual || 0));
    const creada = db.prepare('SELECT * FROM categorias_finanzas WHERE id = ?').get(info.lastInsertRowid);
    return reply.code(201).send(creada);
  });

  // 6. REGISTRAR TRANSACCIÓN ACID
  fastify.post('/transaccion', async (request, reply) => {
    const { cuenta_id, cuenta_destino_id, categoria_id, monto, tipo, descripcion, fecha_hora, idempotency_key = null } =
      request.body || {};
    const valor = Number(monto);
    const fechaFinal = fecha_hora || new Date().toISOString();

    try {
      if (!Number.isFinite(valor) || valor <= 0) throw new Error('El monto debe ser mayor a 0');

      const txCreada = runInTransaction(db, () => {
        if (idempotency_key) {
          const dup = db.prepare('SELECT * FROM transacciones WHERE idempotency_key = ?').get(String(idempotency_key));
          if (dup) return { duplicada: true, ...dup };
        }

        if (tipo === 'TRANSFERENCIA') {
          if (!cuenta_destino_id || Number(cuenta_id) === Number(cuenta_destino_id)) {
            throw new Error('Selecciona cuentas origen y destino diferentes');
          }
          const origen = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(Number(cuenta_id));
          const destino = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(Number(cuenta_destino_id));
          if (!origen || !destino) throw new Error('Cuenta origen o destino no encontrada');

          const info = db
            .prepare(
              `INSERT INTO transacciones (cuenta_id, cuenta_destino_id, monto, tipo, descripcion, fecha_hora, idempotency_key)
               VALUES (?, ?, ?, 'TRANSFERENCIA', ?, ?, ?)`
            )
            .run(origen.id, destino.id, valor, descripcion || '', fechaFinal, idempotency_key);

          const dOrig = calcularDeltaSaldo(origen.tipo_cuenta, 'TRANSFERENCIA', valor, 'ORIGEN');
          const dDest = calcularDeltaSaldo(destino.tipo_cuenta, 'TRANSFERENCIA', valor, 'DESTINO');
          db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(dOrig, origen.id);
          db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(dDest, destino.id);

          return db.prepare('SELECT * FROM transacciones WHERE id = ?').get(info.lastInsertRowid);
        }

        if (tipo !== 'INGRESO' && tipo !== 'GASTO') throw new Error('Tipo de transacción inválido');
        const cuenta = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(Number(cuenta_id));
        if (!cuenta) throw new Error('Cuenta no encontrada');
        const cat = db.prepare('SELECT * FROM categorias_finanzas WHERE id = ?').get(Number(categoria_id));
        if (!cat) throw new Error('Categoría no encontrada');

        const info = db
          .prepare(
            `INSERT INTO transacciones (cuenta_id, categoria_id, monto, tipo, descripcion, fecha_hora, idempotency_key)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(cuenta.id, cat.id, valor, tipo, descripcion || '', fechaFinal, idempotency_key);

        const delta = calcularDeltaSaldo(cuenta.tipo_cuenta, tipo, valor, 'ORIGEN');
        db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(delta, cuenta.id);

        return db.prepare('SELECT * FROM transacciones WHERE id = ?').get(info.lastInsertRowid);
      });

      return reply.code(201).send(txCreada);
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  // 7. EDITAR TRANSACCIÓN ACID
  fastify.put('/transaccion/:id', async (request, reply) => {
    const txId = Number(request.params.id);
    const { cuenta_id, categoria_id, monto, descripcion } = request.body || {};
    const nuevoMonto = Number(monto);

    try {
      if (!Number.isFinite(nuevoMonto) || nuevoMonto <= 0) throw new Error('El monto debe ser mayor a 0');

      runInTransaction(db, () => {
        const prev = db.prepare('SELECT * FROM transacciones WHERE id = ?').get(txId);
        if (!prev) throw new Error('Movimiento no encontrado');
        if (prev.tipo === 'TRANSFERENCIA') throw new Error('Las transferencias deben eliminarse y volver a crearse');

        const cuentaAnt = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(prev.cuenta_id);
        const nuevaCuenta = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(Number(cuenta_id));
        if (!nuevaCuenta) throw new Error('Cuenta destino no encontrada');

        const cat = db.prepare('SELECT * FROM categorias_finanzas WHERE id = ?').get(Number(categoria_id));
        if (!cat) throw new Error('Categoría no encontrada');
        if (cat.tipo !== prev.tipo) throw new Error('La categoría no corresponde al tipo del movimiento');

        const rev = -calcularDeltaSaldo(cuentaAnt?.tipo_cuenta, prev.tipo, Number(prev.monto), 'ORIGEN');
        db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(rev, prev.cuenta_id);

        const apl = calcularDeltaSaldo(nuevaCuenta.tipo_cuenta, prev.tipo, nuevoMonto, 'ORIGEN');
        db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(apl, nuevaCuenta.id);

        db.prepare(
          'UPDATE transacciones SET cuenta_id = ?, categoria_id = ?, monto = ?, descripcion = ? WHERE id = ?'
        ).run(nuevaCuenta.id, cat.id, nuevoMonto, descripcion || '', txId);
      });

      return { ok: true };
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  // 8. ELIMINAR TRANSACCIÓN ACID
  fastify.delete('/transaccion/:id', async (request, reply) => {
    const txId = Number(request.params.id);
    try {
      runInTransaction(db, () => {
        const prev = db.prepare('SELECT * FROM transacciones WHERE id = ?').get(txId);
        if (!prev) throw new Error('Movimiento no encontrado');

        const cOrig = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(prev.cuenta_id);
        const cDest = prev.cuenta_destino_id
          ? db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(prev.cuenta_destino_id)
          : null;

        if (prev.tipo === 'TRANSFERENCIA') {
          const revO = -calcularDeltaSaldo(cOrig?.tipo_cuenta, 'TRANSFERENCIA', Number(prev.monto), 'ORIGEN');
          db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(revO, prev.cuenta_id);
          if (prev.cuenta_destino_id) {
            const revD = -calcularDeltaSaldo(cDest?.tipo_cuenta, 'TRANSFERENCIA', Number(prev.monto), 'DESTINO');
            db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(
              revD,
              prev.cuenta_destino_id
            );
          }
        } else {
          const rev = -calcularDeltaSaldo(cOrig?.tipo_cuenta, prev.tipo, Number(prev.monto), 'ORIGEN');
          db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(rev, prev.cuenta_id);
        }

        if (prev.deuda_id) {
          db.prepare(
            `UPDATE deudas_prestamos
             SET monto_pendiente = MIN(monto_total, ROUND(monto_pendiente + ?, 2)),
                 estado = 'PENDIENTE'
             WHERE id = ?`
          ).run(Number(prev.monto), prev.deuda_id);
        }

        db.prepare('DELETE FROM transacciones WHERE id = ?').run(txId);
      });

      return reply.code(204).send();
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  // 9. CONTRATOS
  fastify.get('/contratos', async () => {
    return db
      .prepare(
        `SELECT ct.*, cm.nombre AS cuenta_nombre
         FROM contratos ct
         LEFT JOIN cuentas_metodo cm ON ct.cuenta_destino_id = cm.id
         ORDER BY ct.estado ASC, ct.creado_en DESC`
      )
      .all();
  });

  fastify.post('/contratos', async (request, reply) => {
    const {
      empresa,
      cargo,
      monto_mensual,
      frecuencia_pago = 'MENSUAL',
      dia_pago_1,
      dia_pago_2,
      fecha_inicio,
      duracion_meses = 12,
      cuenta_destino_id,
      incluye_prestaciones = false,
      valor_cesantias_estimado = 0,
    } = request.body || {};

    try {
      const info = db
        .prepare(
          `INSERT INTO contratos (
             empresa, cargo, monto_mensual, frecuencia_pago, dia_pago_1, dia_pago_2,
             fecha_inicio, duracion_meses, cuenta_destino_id, incluye_prestaciones, valor_cesantias_estimado
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(empresa).trim(),
          String(cargo).trim(),
          Number(monto_mensual),
          frecuencia_pago,
          Number(dia_pago_1),
          frecuencia_pago === 'QUINCENAL' ? Number(dia_pago_2) : null,
          fecha_inicio,
          Number(duracion_meses),
          Number(cuenta_destino_id),
          incluye_prestaciones ? 1 : 0,
          Number(valor_cesantias_estimado || 0)
        );
      return reply.code(201).send(db.prepare('SELECT * FROM contratos WHERE id = ?').get(info.lastInsertRowid));
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.post('/contratos/:id/cobrar', async (request, reply) => {
    const contratoId = Number(request.params.id);
    const valor = Number(request.body?.monto_recibido);
    try {
      if (!Number.isFinite(valor) || valor <= 0) throw new Error('El monto recibido debe ser mayor a 0');
      runInTransaction(db, () => {
        const ct = db.prepare('SELECT * FROM contratos WHERE id = ?').get(contratoId);
        if (!ct) throw new Error('Contrato no encontrado');
        const cuenta = db.prepare('SELECT id FROM cuentas_metodo WHERE id = ?').get(ct.cuenta_destino_id);
        if (!cuenta) throw new Error('Cuenta destino del contrato no encontrada');

        let cat = db
          .prepare(`SELECT id FROM categorias_finanzas WHERE tipo = 'INGRESO' AND lower(nombre) LIKE '%salario%' LIMIT 1`)
          .get();
        if (!cat) {
          const ins = db
            .prepare(`INSERT INTO categorias_finanzas (nombre, tipo) VALUES ('Salario Contrato', 'INGRESO')`)
            .run();
          cat = { id: ins.lastInsertRowid };
        }

        db.prepare(
          `INSERT INTO transacciones (cuenta_id, categoria_id, monto, tipo, descripcion, fecha_hora)
           VALUES (?, ?, ?, 'INGRESO', ?, ?)`
        ).run(ct.cuenta_destino_id, cat.id, valor, `Pago contrato ${ct.empresa}`, new Date().toISOString());

        db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(
          valor,
          ct.cuenta_destino_id
        );
      });
      return { ok: true };
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.delete('/contratos/:id', async (request, reply) => {
    db.prepare('DELETE FROM contratos WHERE id = ?').run(Number(request.params.id));
    return reply.code(204).send();
  });

  // 10. DEUDAS Y PRÉSTAMOS
  fastify.get('/deudas', async () => {
    return db
      .prepare(
        `SELECT dp.*,
                COALESCE(ab.total_abonado, 0) AS total_abonado,
                COALESCE(ab.cantidad_abonos, 0) AS cantidad_abonos,
                ab.ultimo_abono_fecha
         FROM deudas_prestamos dp
         LEFT JOIN (
           SELECT deuda_id,
                  SUM(monto) AS total_abonado,
                  COUNT(*) AS cantidad_abonos,
                  MAX(fecha_hora) AS ultimo_abono_fecha
           FROM transacciones
           WHERE deuda_id IS NOT NULL
           GROUP BY deuda_id
         ) ab ON ab.deuda_id = dp.id
         ORDER BY dp.estado ASC, (dp.fecha_limite IS NULL) ASC, dp.fecha_limite ASC, dp.id DESC`
      )
      .all();
  });

  fastify.get('/deudas/:id/historial', async (request) => {
    return db
      .prepare(
        `SELECT t.id, t.monto, t.tipo, t.descripcion, t.fecha_hora, c.nombre AS cuenta_nombre
         FROM transacciones t
         LEFT JOIN cuentas_metodo c ON c.id = t.cuenta_id
         WHERE t.deuda_id = ?
         ORDER BY t.fecha_hora DESC`
      )
      .all(Number(request.params.id));
  });

  fastify.post('/deudas', async (request, reply) => {
    const {
      tipo,
      persona_entidad,
      concepto = '',
      monto_total,
      fecha_limite = null,
      tasa_interes_mensual = 0,
      numero_cuotas = 1,
      notas = '',
    } = request.body || {};
    const totalNum = Number(monto_total);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      return reply.code(400).send({ error: 'El monto total debe ser mayor a 0' });
    }
    const info = db
      .prepare(
        `INSERT INTO deudas_prestamos (
           tipo, persona_entidad, concepto, monto_total, monto_pendiente, fecha_limite,
           tasa_interes_mensual, numero_cuotas, cuotas_pagadas, notas
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        tipo,
        String(persona_entidad).trim(),
        concepto || '',
        totalNum,
        totalNum,
        fecha_limite || null,
        Number(tasa_interes_mensual || 0),
        Math.max(1, Number(numero_cuotas || 1)),
        notas || ''
      );
    return reply.code(201).send(db.prepare('SELECT * FROM deudas_prestamos WHERE id = ?').get(info.lastInsertRowid));
  });

  fastify.put('/deudas/:id', async (request, reply) => {
    const deudaId = Number(request.params.id);
    const prev = db.prepare('SELECT * FROM deudas_prestamos WHERE id = ?').get(deudaId);
    if (!prev) return reply.code(404).send({ error: 'Deuda no encontrada' });

    const {
      tipo,
      persona_entidad,
      concepto,
      monto_total,
      monto_pendiente,
      fecha_limite,
      tasa_interes_mensual,
      numero_cuotas,
      notas,
    } = request.body || {};

    const pendienteFinal =
      monto_pendiente !== undefined && monto_pendiente !== ''
        ? Math.max(0, Number(monto_pendiente))
        : Number(prev.monto_pendiente);
    const estadoFinal = pendienteFinal === 0 ? 'PAGADO' : 'PENDIENTE';

    db.prepare(
      `UPDATE deudas_prestamos
       SET tipo = ?, persona_entidad = ?, concepto = ?, monto_total = ?,
           monto_pendiente = ?, estado = ?, fecha_limite = ?,
           tasa_interes_mensual = ?, numero_cuotas = ?, notas = ?
       WHERE id = ?`
    ).run(
      tipo || prev.tipo,
      persona_entidad ? String(persona_entidad).trim() : prev.persona_entidad,
      concepto !== undefined ? concepto : prev.concepto,
      monto_total !== undefined && monto_total !== '' ? Number(monto_total) : prev.monto_total,
      pendienteFinal,
      estadoFinal,
      fecha_limite !== undefined ? fecha_limite || null : prev.fecha_limite,
      tasa_interes_mensual !== undefined && tasa_interes_mensual !== ''
        ? Number(tasa_interes_mensual)
        : prev.tasa_interes_mensual,
      numero_cuotas !== undefined && numero_cuotas !== '' ? Math.max(1, Number(numero_cuotas)) : prev.numero_cuotas,
      notas !== undefined ? notas : prev.notas,
      deudaId
    );
    return db.prepare('SELECT * FROM deudas_prestamos WHERE id = ?').get(deudaId);
  });

  fastify.get('/transacciones-disponibles', async (request) => {
    const { tipo } = request.query || {};
    if (tipo === 'INGRESO' || tipo === 'GASTO') {
      return db
        .prepare(
          `SELECT t.id, t.monto, t.tipo, t.descripcion, t.fecha_hora, c.nombre AS cuenta_nombre
           FROM transacciones t
           JOIN cuentas_metodo c ON t.cuenta_id = c.id
           WHERE t.deuda_id IS NULL AND COALESCE(t.es_ajuste, 0) = 0 AND t.tipo = ?
           ORDER BY t.fecha_hora DESC LIMIT 30`
        )
        .all(tipo);
    }
    return db
      .prepare(
        `SELECT t.id, t.monto, t.tipo, t.descripcion, t.fecha_hora, c.nombre AS cuenta_nombre
         FROM transacciones t
         JOIN cuentas_metodo c ON t.cuenta_id = c.id
         WHERE t.deuda_id IS NULL AND COALESCE(t.es_ajuste, 0) = 0
         ORDER BY t.fecha_hora DESC LIMIT 30`
      )
      .all();
  });

  fastify.post('/deudas/:id/abonar', async (request, reply) => {
    const deudaId = Number(request.params.id);
    const { monto_abono, cuenta_id, nota = '', transaccion_id = null } = request.body || {};

    try {
      const res = runInTransaction(db, () => {
        const deuda = db.prepare('SELECT * FROM deudas_prestamos WHERE id = ?').get(deudaId);
        if (!deuda) throw new Error('Registro no encontrado');
        const tipoTxEsperado = deuda.tipo === 'POR_COBRAR' ? 'INGRESO' : 'GASTO';

        if (transaccion_id) {
          const tx = db
            .prepare('SELECT * FROM transacciones WHERE id = ? AND deuda_id IS NULL')
            .get(Number(transaccion_id));
          if (!tx) throw new Error('Transacción no encontrada o ya vinculada a otra deuda');
          if (tx.tipo !== tipoTxEsperado) {
            throw new Error(`Esta deuda requiere vincular un movimiento de tipo ${tipoTxEsperado}`);
          }
          const nuevoPendiente = Math.max(0, Math.round((Number(deuda.monto_pendiente) - Number(tx.monto)) * 100) / 100);
          const nuevoEstado = nuevoPendiente === 0 ? 'PAGADO' : 'PENDIENTE';
          db.prepare(
            'UPDATE deudas_prestamos SET monto_pendiente = ?, estado = ?, cuotas_pagadas = cuotas_pagadas + 1 WHERE id = ?'
          ).run(nuevoPendiente, nuevoEstado, deudaId);
          db.prepare('UPDATE transacciones SET deuda_id = ? WHERE id = ?').run(deudaId, tx.id);
          return { ok: true, modo: 'VINCULADO', nuevo_pendiente: nuevoPendiente, estado: nuevoEstado };
        }

        const abono = Number(monto_abono);
        if (!Number.isFinite(abono) || abono <= 0) throw new Error('El abono debe ser mayor a 0');
        const cuenta = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(Number(cuenta_id));
        if (!cuenta) throw new Error('Cuenta afectada no encontrada');

        const nuevoPendiente = Math.max(0, Math.round((Number(deuda.monto_pendiente) - abono) * 100) / 100);
        const nuevoEstado = nuevoPendiente === 0 ? 'PAGADO' : 'PENDIENTE';
        db.prepare(
          'UPDATE deudas_prestamos SET monto_pendiente = ?, estado = ?, cuotas_pagadas = cuotas_pagadas + 1 WHERE id = ?'
        ).run(nuevoPendiente, nuevoEstado, deudaId);

        const nombreCat = deuda.tipo === 'POR_COBRAR' ? 'Cobro Préstamo' : 'Pago Deuda';
        let cat = db
          .prepare('SELECT id FROM categorias_finanzas WHERE nombre = ? AND tipo = ? LIMIT 1')
          .get(nombreCat, tipoTxEsperado);
        if (!cat) {
          const ins = db
            .prepare('INSERT INTO categorias_finanzas (nombre, tipo) VALUES (?, ?)')
            .run(nombreCat, tipoTxEsperado);
          cat = { id: ins.lastInsertRowid };
        }

        const descTx =
          nota && nota.trim() ? `${nombreCat}: ${deuda.persona_entidad} (${nota.trim()})` : `${nombreCat}: ${deuda.persona_entidad}`;
        db.prepare(
          `INSERT INTO transacciones (cuenta_id, categoria_id, deuda_id, monto, tipo, descripcion, fecha_hora)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(cuenta.id, cat.id, deudaId, abono, tipoTxEsperado, descTx, new Date().toISOString());

        const delta = calcularDeltaSaldo(cuenta.tipo_cuenta, tipoTxEsperado, abono);
        db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(delta, cuenta.id);

        return { ok: true, modo: 'MANUAL', nuevo_pendiente: nuevoPendiente, estado: nuevoEstado };
      });

      return res;
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.delete('/deudas/:id', async (request, reply) => {
    db.prepare('DELETE FROM deudas_prestamos WHERE id = ?').run(Number(request.params.id));
    return reply.code(204).send();
  });

  // 11. GASTOS FIJOS
  fastify.get('/gastos-fijos', async () => {
    return db
      .prepare(
        `SELECT gf.*, cm.nombre AS cuenta_nombre, cat.nombre AS categoria_nombre
         FROM gastos_fijos gf
         LEFT JOIN cuentas_metodo cm ON gf.cuenta_id = cm.id
         LEFT JOIN categorias_finanzas cat ON gf.categoria_id = cat.id
         WHERE gf.activo = 1
         ORDER BY gf.dia_pago ASC`
      )
      .all();
  });

  fastify.post('/gastos-fijos', async (request, reply) => {
    const { concepto, monto_mensual, dia_pago, cuenta_id, categoria_id = null } = request.body || {};
    try {
      const info = db
        .prepare(
          `INSERT INTO gastos_fijos (concepto, monto_mensual, dia_pago, cuenta_id, categoria_id)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          String(concepto).trim(),
          Number(monto_mensual),
          Number(dia_pago),
          Number(cuenta_id),
          categoria_id ? Number(categoria_id) : null
        );
      return reply.code(201).send(db.prepare('SELECT * FROM gastos_fijos WHERE id = ?').get(info.lastInsertRowid));
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.post('/gastos-fijos/:id/pagar', async (request, reply) => {
    const gfId = Number(request.params.id);
    const { monto_pagado, cuenta_id } = request.body || {};
    try {
      runInTransaction(db, () => {
        const gf = db.prepare('SELECT * FROM gastos_fijos WHERE id = ?').get(gfId);
        if (!gf) throw new Error('Gasto fijo no encontrado');
        const cuentaDestino = Number(cuenta_id || gf.cuenta_id);
        const valor = Number(monto_pagado || gf.monto_mensual);
        if (!Number.isFinite(valor) || valor <= 0) throw new Error('El monto a pagar debe ser mayor a 0');

        const cuenta = db.prepare('SELECT * FROM cuentas_metodo WHERE id = ?').get(cuentaDestino);
        if (!cuenta) throw new Error('Cuenta no encontrada');

        let catId = gf.categoria_id;
        if (!catId) {
          let cat = db
            .prepare(`SELECT id FROM categorias_finanzas WHERE tipo = 'GASTO' AND nombre = 'Gastos Fijos' LIMIT 1`)
            .get();
          if (!cat) {
            const ins = db
              .prepare(`INSERT INTO categorias_finanzas (nombre, tipo) VALUES ('Gastos Fijos', 'GASTO')`)
              .run();
            cat = { id: ins.lastInsertRowid };
          }
          catId = cat.id;
        }

        db.prepare(
          `INSERT INTO transacciones (cuenta_id, categoria_id, monto, tipo, descripcion, fecha_hora)
           VALUES (?, ?, ?, 'GASTO', ?, ?)`
        ).run(cuentaDestino, catId, valor, `Pago mensual: ${gf.concepto}`, new Date().toISOString());

        const delta = calcularDeltaSaldo(cuenta.tipo_cuenta, 'GASTO', valor, 'ORIGEN');
        db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(
          delta,
          cuentaDestino
        );
      });
      return { ok: true };
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.delete('/gastos-fijos/:id', async (request, reply) => {
    db.prepare('DELETE FROM gastos_fijos WHERE id = ?').run(Number(request.params.id));
    return reply.code(204).send();
  });

  // 12. IMPORTAR NOTIFICACIÓN BANCARIA (100% OFFLINE — MACRODROID PUSH/SMS + IDEMPOTENCIA)
  fastify.post('/importar-notificacion', async (request, reply) => {
    if (!validarWebhookSiAplica(request, reply)) return;
    const esTextoPlano = typeof request.body === 'string';
    const bodyObj = esTextoPlano ? {} : request.body || {};
    const queryAuto =
      request.query?.auto_registrar === 'true' ||
      request.query?.auto_registrar === '1' ||
      request.query?.auto_registrar === true;
    const auto_registrar = bodyObj.auto_registrar !== undefined ? Boolean(bodyObj.auto_registrar) : queryAuto;
    const idempotency_key = bodyObj.idempotency_key || request.query?.idempotency_key || null;

    let texto = '';
    let app = bodyObj.app || request.query?.app || '';
    if (esTextoPlano) {
      texto = request.body;
    } else if (bodyObj.texto || bodyObj.titulo || bodyObj.texto_largo) {
      const partes = [bodyObj.titulo, bodyObj.texto, bodyObj.texto_largo].filter(
        (p) => p && String(p).trim()
      );
      texto = partes.join('\n');
    }

    if (!texto || !String(texto).trim()) {
      return reply.code(400).send({ error: 'Pega el texto de la notificación bancaria o SMS.' });
    }

    const nombreUsuario = getConfig(db, 'nombre_usuario', 'Kevyn');
    let llavesPropias = ['@xma291'];
    try {
      llavesPropias = JSON.parse(getConfig(db, 'llaves_propias', '["@xma291"]'));
    } catch {
      llavesPropias = ['@xma291'];
    }

    const cuentas = db.prepare('SELECT id, nombre, tipo_cuenta, ultimos_4 FROM cuentas_metodo ORDER BY id ASC').all();
    const cats = db.prepare('SELECT id, nombre, tipo FROM categorias_finanzas ORDER BY id ASC').all();
    const cuentasNombres = cuentas.filter((c) => c.tipo_cuenta !== 'EFECTIVO').map((c) => c.nombre);

    const parsed = parsearNotificacionBancaria(texto, { nombreUsuario, llavesPropias, app, cuentasNombres });
    if (!parsed || !parsed.monto) {
      return reply.code(400).send({
        error: 'No se detectó un monto o notificación bancaria válida. Incluye el valor (ej: $45.000).',
      });
    }

    const norm = (s) =>
      String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const bancoNorm = norm(parsed.banco);
    const coincideBanco = (c) => bancoNorm && norm(c.nombre).includes(bancoNorm);

    const cuentaMatch =
      (parsed.ultimos_4 && cuentas.find((c) => c.ultimos_4 && String(c.ultimos_4) === String(parsed.ultimos_4))) ||
      (bancoNorm && parsed.tipo_cuenta_hint && cuentas.find((c) => coincideBanco(c) && c.tipo_cuenta === parsed.tipo_cuenta_hint)) ||
      (bancoNorm && cuentas.find((c) => coincideBanco(c) && c.tipo_cuenta === 'DEBITO')) ||
      (bancoNorm && cuentas.find((c) => coincideBanco(c) && c.tipo_cuenta !== 'INVERSION')) ||
      (parsed.tipo_cuenta_hint && cuentas.find((c) => c.tipo_cuenta === parsed.tipo_cuenta_hint)) ||
      (bancoNorm && cuentas.find((c) => coincideBanco(c))) ||
      cuentas[0] ||
      null;

    let cuentaDestinoMatch = null;
    if (parsed.tipo === 'TRANSFERENCIA') {
      cuentaDestinoMatch =
        (parsed.destino_tipo === 'EFECTIVO' &&
          cuentas.find((c) => c.tipo_cuenta === 'EFECTIVO' || c.nombre.toLowerCase().includes('efectivo'))) ||
        (parsed.destino_hint &&
          cuentas.find(
            (c) => c.id !== cuentaMatch?.id && c.nombre.toLowerCase().includes(parsed.destino_hint.toLowerCase())
          )) ||
        cuentas.find((c) => c.id !== cuentaMatch?.id) ||
        null;
    }

    const catsDelTipo = cats.filter((c) => c.tipo === parsed.tipo);
    const categoriaMatch =
      (parsed.categoria_hint &&
        catsDelTipo.find((c) => c.nombre.toLowerCase().includes(parsed.categoria_hint.toLowerCase()))) ||
      catsDelTipo[0] ||
      null;

    if (!auto_registrar) {
      return {
        ...parsed,
        cuenta_sugerida_id: cuentaMatch?.id || null,
        cuenta_sugerida_nombre: cuentaMatch?.nombre || null,
        cuenta_destino_sugerida_id: cuentaDestinoMatch?.id || null,
        cuenta_destino_sugerida_nombre: cuentaDestinoMatch?.nombre || null,
        categoria_sugerida_id: categoriaMatch?.id || null,
      };
    }

    if (
      !cuentaMatch ||
      (parsed.tipo !== 'TRANSFERENCIA' && !categoriaMatch) ||
      (parsed.tipo === 'TRANSFERENCIA' && !cuentaDestinoMatch)
    ) {
      return reply.code(400).send({ error: 'Faltan cuentas o categorías para auto-registrar este movimiento.' });
    }

    // Clave de idempotencia automática por contenido + fecha si MacroDroid no envía una explícita
    const fechaFinal = parsed.fecha_hora || new Date().toISOString();
    const idemKey =
      idempotency_key ||
      crypto
        .createHash('sha256')
        .update(`${parsed.tipo}|${parsed.monto}|${parsed.descripcion}|${fechaFinal.slice(0, 16)}`)
        .digest('hex')
        .slice(0, 32);

    try {
      const res = runInTransaction(db, () => {
        const dup = db.prepare('SELECT * FROM transacciones WHERE idempotency_key = ?').get(idemKey);
        if (dup) {
          return { ok: true, duplicada: true, transaccion: dup, detectado: parsed };
        }

        if (parsed.tipo === 'TRANSFERENCIA') {
          const info = db
            .prepare(
              `INSERT INTO transacciones (cuenta_id, cuenta_destino_id, monto, tipo, descripcion, fecha_hora, idempotency_key)
               VALUES (?, ?, ?, 'TRANSFERENCIA', ?, ?, ?)`
            )
            .run(cuentaMatch.id, cuentaDestinoMatch.id, parsed.monto, parsed.descripcion, fechaFinal, idemKey);

          db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(
            calcularDeltaSaldo(cuentaMatch.tipo_cuenta, 'TRANSFERENCIA', parsed.monto, 'ORIGEN'),
            cuentaMatch.id
          );
          db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(
            calcularDeltaSaldo(cuentaDestinoMatch.tipo_cuenta, 'TRANSFERENCIA', parsed.monto, 'DESTINO'),
            cuentaDestinoMatch.id
          );
          const tx = db.prepare('SELECT * FROM transacciones WHERE id = ?').get(info.lastInsertRowid);
          return { ok: true, duplicada: false, transaccion: tx, detectado: parsed };
        }

        const info = db
          .prepare(
            `INSERT INTO transacciones (cuenta_id, categoria_id, monto, tipo, descripcion, fecha_hora, idempotency_key)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(cuentaMatch.id, categoriaMatch.id, parsed.monto, parsed.tipo, parsed.descripcion, fechaFinal, idemKey);

        db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(
          calcularDeltaSaldo(cuentaMatch.tipo_cuenta, parsed.tipo, parsed.monto, 'ORIGEN'),
          cuentaMatch.id
        );

        const tx = db.prepare('SELECT * FROM transacciones WHERE id = ?').get(info.lastInsertRowid);
        return { ok: true, duplicada: false, transaccion: tx, detectado: parsed };
      });

      return reply.code(res.duplicada ? 200 : 201).send(res);
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  // 13. MACRODROID — GASTO / INGRESO RÁPIDO (Quick Tile, Widget o Geofence)
  fastify.post('/macrodroid/gasto-rapido', async (request, reply) => {
    if (!validarWebhookSiAplica(request, reply)) return;
    const {
      monto,
      descripcion = 'Gasto rápido MacroDroid',
      tipo = 'GASTO',
      cuenta = 'EFECTIVO',
      categoria = null,
      idempotency_key = null,
    } = request.body || {};

    const valor = Number(String(monto || '').replace(/[^\d.]/g, ''));
    if (!Number.isFinite(valor) || valor <= 0) {
      return reply.code(400).send({ error: 'Monto inválido (debe ser > 0)' });
    }
    const tipoFinal = tipo === 'INGRESO' ? 'INGRESO' : 'GASTO';

    const cuentas = db.prepare('SELECT * FROM cuentas_metodo ORDER BY id ASC').all();
    const cuentaMatch =
      cuentas.find((c) => c.nombre.toLowerCase() === String(cuenta).toLowerCase()) ||
      cuentas.find((c) => c.tipo_cuenta === String(cuenta).toUpperCase()) ||
      cuentas.find((c) => c.tipo_cuenta === 'EFECTIVO') ||
      cuentas[0];
    if (!cuentaMatch) return reply.code(400).send({ error: 'No hay cuentas creadas' });

    const cats = db.prepare('SELECT * FROM categorias_finanzas WHERE tipo = ? ORDER BY id ASC').all(tipoFinal);
    const catMatch =
      (categoria && cats.find((c) => c.nombre.toLowerCase().includes(String(categoria).toLowerCase()))) ||
      cats.find((c) => c.nombre.toLowerCase().includes('otros')) ||
      cats[0];
    if (!catMatch) return reply.code(400).send({ error: 'No hay categorías disponibles' });

    try {
      const tx = runInTransaction(db, () => {
        if (idempotency_key) {
          const dup = db.prepare('SELECT * FROM transacciones WHERE idempotency_key = ?').get(String(idempotency_key));
          if (dup) return { duplicada: true, transaccion: dup };
        }
        const info = db
          .prepare(
            `INSERT INTO transacciones (cuenta_id, categoria_id, monto, tipo, descripcion, fecha_hora, idempotency_key)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(cuentaMatch.id, catMatch.id, valor, tipoFinal, String(descripcion).trim(), new Date().toISOString(), idempotency_key);

        const delta = calcularDeltaSaldo(cuentaMatch.tipo_cuenta, tipoFinal, valor, 'ORIGEN');
        db.prepare('UPDATE cuentas_metodo SET saldo_actual = ROUND(saldo_actual + ?, 2) WHERE id = ?').run(
          delta,
          cuentaMatch.id
        );

        const cuentaAct = db.prepare('SELECT saldo_actual FROM cuentas_metodo WHERE id = ?').get(cuentaMatch.id);
        return {
          duplicada: false,
          transaccion: db.prepare('SELECT * FROM transacciones WHERE id = ?').get(info.lastInsertRowid),
          mensaje_notificacion: `${tipoFinal === 'INGRESO' ? '+' : '-'}${formatoCOP(valor)} en ${cuentaMatch.nombre} (${descripcion}). Nuevo saldo: ${formatoCOP(cuentaAct.saldo_actual)}`,
        };
      });

      return reply.code(tx.duplicada ? 200 : 201).send({ ok: true, ...tx });
    } catch (err) {
      return reply.code(400).send({ error: err.message });
    }
  });

  // 14. MACRODROID — RESUMEN DIARIO PARA NOTIFICACIÓN NATIVA ANDROID
  fastify.get('/macrodroid/resumen-diario', async (request, reply) => {
    if (!validarWebhookSiAplica(request, reply)) return;
    try {
      capitalizarInversionesPendientes(db);
    } catch {
      // ignore
    }

    const hoy = partesHoyBogota();
    const hoyISO = hoyBogotaISO();
    const cuentas = db.prepare('SELECT * FROM cuentas_metodo ORDER BY id ASC').all();
    const txs = db.prepare('SELECT * FROM transacciones WHERE COALESCE(es_ajuste, 0) = 0').all();
    const gastosFijos = db.prepare('SELECT * FROM gastos_fijos WHERE activo = 1').all();
    const deudas = db.prepare(`SELECT * FROM deudas_prestamos WHERE estado = 'PENDIENTE'`).all();

    const liquidez = cuentas
      .filter((c) => c.tipo_cuenta === 'EFECTIVO' || c.tipo_cuenta === 'DEBITO')
      .reduce((acc, c) => acc + Number(c.saldo_actual || 0), 0);
    const inversiones = cuentas
      .filter((c) => c.tipo_cuenta === 'INVERSION')
      .reduce((acc, c) => acc + Number(c.saldo_actual || 0), 0);
    const deudaTarjetas = cuentas
      .filter((c) => c.tipo_cuenta === 'CREDITO')
      .reduce((acc, c) => acc + Math.max(0, Number(c.saldo_actual || 0)), 0);

    let gastadoHoy = 0;
    let gastadoMes = 0;
    let ingresosMes = 0;
    for (const tx of txs) {
      const p = mesAnioBogota(tx.fecha_hora);
      if (!p) continue;
      if (p.fechaISO === hoyISO && tx.tipo === 'GASTO') gastadoHoy += Number(tx.monto || 0);
      if (p.mes === hoy.mes && p.anio === hoy.anio) {
        if (tx.tipo === 'GASTO') gastadoMes += Number(tx.monto || 0);
        if (tx.tipo === 'INGRESO') ingresosMes += Number(tx.monto || 0);
      }
    }

    // Alertas próximas (gastos fijos en los próximos 3 días)
    const alertas = [];
    for (const gf of gastosFijos) {
      const diff = Number(gf.dia_pago) - hoy.dia;
      if (diff >= 0 && diff <= 3) {
        alertas.push(`${gf.concepto} (${formatoCOP(gf.monto_mensual)}) día ${gf.dia_pago}`);
      }
    }
    for (const c of cuentas.filter((x) => x.tipo_cuenta === 'CREDITO' && x.dia_pago_limite && Number(x.saldo_actual) > 0)) {
      const diff = Number(c.dia_pago_limite) - hoy.dia;
      if (diff >= 0 && diff <= 3) {
        alertas.push(`Pago ${c.nombre} (${formatoCOP(c.saldo_actual)}) día ${c.dia_pago_limite}`);
      }
    }

    const totalPorPagar = deudas
      .filter((d) => d.tipo === 'POR_PAGAR')
      .reduce((acc, d) => acc + Number(d.monto_pendiente || 0), 0);

    const lineas = [
      `Liquidez: ${formatoCOP(liquidez)}${inversiones > 0 ? ` | Inv: ${formatoCOP(inversiones)}` : ''}`,
      `Hoy: -${formatoCOP(gastadoHoy)} | Mes: +${formatoCOP(ingresosMes)} / -${formatoCOP(gastadoMes)}`,
    ];
    if (deudaTarjetas > 0) lineas.push(`Tarjetas: ${formatoCOP(deudaTarjetas)}`);
    if (totalPorPagar > 0) lineas.push(`Deudas pendientes: ${formatoCOP(totalPorPagar)}`);
    if (alertas.length > 0) lineas.push(`Próximos pagos: ${alertas.join(', ')}`);

    return {
      fecha: hoyISO,
      liquidez,
      inversiones,
      deuda_tarjetas: deudaTarjetas,
      gastado_hoy: gastadoHoy,
      gastado_mes: gastadoMes,
      ingresos_mes: ingresosMes,
      alertas,
      texto_notificacion: lineas.join('\n'),
    };
  });

  // 15. BACKUP COMPLETO JSON (EXPORTAR / IMPORTAR — manual o programado con MacroDroid)
  fastify.get('/backup/export', async (request, reply) => {
    if (!validarWebhookSiAplica(request, reply)) return;
    const payload = {
      version: 1,
      exportado_en: new Date().toISOString(),
      config_local: db.prepare('SELECT * FROM config_local').all(),
      cuentas_metodo: db.prepare('SELECT * FROM cuentas_metodo ORDER BY id ASC').all(),
      categorias_finanzas: db.prepare('SELECT * FROM categorias_finanzas ORDER BY id ASC').all(),
      deudas_prestamos: db.prepare('SELECT * FROM deudas_prestamos ORDER BY id ASC').all(),
      transacciones: db.prepare('SELECT * FROM transacciones ORDER BY id ASC').all(),
      contratos: db.prepare('SELECT * FROM contratos ORDER BY id ASC').all(),
      gastos_fijos: db.prepare('SELECT * FROM gastos_fijos ORDER BY id ASC').all(),
    };
    reply.header('Content-Disposition', `attachment; filename="finanzas-backup-${hoyBogotaISO()}.json"`);
    return payload;
  });

  fastify.post('/backup/import', async (request, reply) => {
    const data = request.body;
    if (!data || typeof data !== 'object' || !Array.isArray(data.cuentas_metodo)) {
      return reply.code(400).send({ error: 'Archivo de backup inválido' });
    }

    try {
      runInTransaction(db, () => {
        db.exec('DELETE FROM transacciones;');
        db.exec('DELETE FROM gastos_fijos;');
        db.exec('DELETE FROM contratos;');
        db.exec('DELETE FROM deudas_prestamos;');
        db.exec('DELETE FROM categorias_finanzas;');
        db.exec('DELETE FROM cuentas_metodo;');

        const insCuenta = db.prepare(
          `INSERT INTO cuentas_metodo (id, nombre, tipo_cuenta, saldo_inicial, saldo_actual, ultimos_4, cupo_total, dia_corte, dia_pago_limite, tasa_ea, retencion_pct, ultima_fecha_rendimiento, creado_en)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const c of data.cuentas_metodo || []) {
          insCuenta.run(
            c.id, c.nombre, c.tipo_cuenta || 'DEBITO', Number(c.saldo_inicial || 0), Number(c.saldo_actual || 0),
            c.ultimos_4 || null, Number(c.cupo_total || 0), c.dia_corte ?? null, c.dia_pago_limite ?? null,
            Number(c.tasa_ea || 0), Number(c.retencion_pct || 0), c.ultima_fecha_rendimiento || null,
            c.creado_en || new Date().toISOString()
          );
        }

        const insCat = db.prepare(
          'INSERT INTO categorias_finanzas (id, nombre, tipo, presupuesto_mensual) VALUES (?, ?, ?, ?)'
        );
        for (const cat of data.categorias_finanzas || []) {
          insCat.run(cat.id, cat.nombre, cat.tipo, Number(cat.presupuesto_mensual || 0));
        }

        const insDeuda = db.prepare(
          `INSERT INTO deudas_prestamos (id, tipo, persona_entidad, concepto, monto_total, monto_pendiente, estado, fecha_limite, tasa_interes_mensual, numero_cuotas, cuotas_pagadas, notas, creado_en)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const d of data.deudas_prestamos || []) {
          insDeuda.run(
            d.id, d.tipo, d.persona_entidad, d.concepto || '', Number(d.monto_total), Number(d.monto_pendiente),
            d.estado || 'PENDIENTE', d.fecha_limite || null, Number(d.tasa_interes_mensual || 0),
            Number(d.numero_cuotas || 1), Number(d.cuotas_pagadas || 0), d.notas || '', d.creado_en || new Date().toISOString()
          );
        }

        const insTx = db.prepare(
          `INSERT INTO transacciones (id, cuenta_id, cuenta_destino_id, categoria_id, deuda_id, monto, tipo, descripcion, es_ajuste, idempotency_key, fecha_hora)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const t of data.transacciones || []) {
          insTx.run(
            t.id, t.cuenta_id, t.cuenta_destino_id ?? null, t.categoria_id ?? null, t.deuda_id ?? null,
            Number(t.monto), t.tipo, t.descripcion || '', t.es_ajuste ? 1 : 0, t.idempotency_key || null,
            t.fecha_hora || new Date().toISOString()
          );
        }

        const insCt = db.prepare(
          `INSERT INTO contratos (id, empresa, cargo, monto_mensual, frecuencia_pago, dia_pago_1, dia_pago_2, fecha_inicio, duracion_meses, cuenta_destino_id, incluye_prestaciones, valor_cesantias_estimado, estado, creado_en)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const ct of data.contratos || []) {
          insCt.run(
            ct.id, ct.empresa, ct.cargo, Number(ct.monto_mensual), ct.frecuencia_pago || 'MENSUAL',
            Number(ct.dia_pago_1), ct.dia_pago_2 ?? null, ct.fecha_inicio, Number(ct.duracion_meses || 12),
            ct.cuenta_destino_id ?? null, ct.incluye_prestaciones ? 1 : 0, Number(ct.valor_cesantias_estimado || 0),
            ct.estado || 'ACTIVO', ct.creado_en || new Date().toISOString()
          );
        }

        const insGf = db.prepare(
          `INSERT INTO gastos_fijos (id, concepto, monto_mensual, dia_pago, cuenta_id, categoria_id, activo)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const gf of data.gastos_fijos || []) {
          insGf.run(
            gf.id, gf.concepto, Number(gf.monto_mensual), Number(gf.dia_pago),
            gf.cuenta_id ?? null, gf.categoria_id ?? null, gf.activo === 0 ? 0 : 1
          );
        }
      });

      return { ok: true, cuentas: (data.cuentas_metodo || []).length, transacciones: (data.transacciones || []).length };
    } catch (err) {
      return reply.code(400).send({ error: `Error restaurando backup: ${err.message}` });
    }
  });
}

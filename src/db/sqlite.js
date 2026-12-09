import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_CATEGORIAS = [
  ['Alimentación', 'GASTO'],
  ['Transporte', 'GASTO'],
  ['Servicios', 'GASTO'],
  ['Ocio', 'GASTO'],
  ['Salud', 'GASTO'],
  ['Gastos Fijos', 'GASTO'],
  ['Pago Deuda', 'GASTO'],
  ['Otros', 'GASTO'],
  ['Salario', 'INGRESO'],
  ['Cobro Préstamo', 'INGRESO'],
  ['Otros Ingresos', 'INGRESO'],
];

export function crearBaseDatos(dbPath) {
  const rutaFinal = dbPath || process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'finanzas.sqlite');
  if (rutaFinal !== ':memory:') {
    fs.mkdirSync(path.dirname(rutaFinal), { recursive: true });
  }

  const db = new DatabaseSync(rutaFinal);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS config_local (
      clave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cuentas_metodo (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      tipo_cuenta TEXT NOT NULL DEFAULT 'DEBITO',
      saldo_inicial REAL NOT NULL DEFAULT 0,
      saldo_actual REAL NOT NULL DEFAULT 0,
      ultimos_4 TEXT,
      cupo_total REAL NOT NULL DEFAULT 0,
      dia_corte INTEGER,
      dia_pago_limite INTEGER,
      tasa_ea REAL NOT NULL DEFAULT 0,
      retencion_pct REAL NOT NULL DEFAULT 0,
      ultima_fecha_rendimiento TEXT,
      creado_en TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categorias_finanzas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK (tipo IN ('INGRESO', 'GASTO')),
      presupuesto_mensual REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS deudas_prestamos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo TEXT NOT NULL CHECK (tipo IN ('POR_PAGAR', 'POR_COBRAR')),
      persona_entidad TEXT NOT NULL,
      concepto TEXT NOT NULL DEFAULT '',
      monto_total REAL NOT NULL,
      monto_pendiente REAL NOT NULL,
      estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'PAGADO')),
      fecha_limite TEXT,
      tasa_interes_mensual REAL NOT NULL DEFAULT 0,
      numero_cuotas INTEGER NOT NULL DEFAULT 1,
      cuotas_pagadas INTEGER NOT NULL DEFAULT 0,
      notas TEXT NOT NULL DEFAULT '',
      creado_en TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transacciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cuenta_id INTEGER NOT NULL REFERENCES cuentas_metodo(id),
      cuenta_destino_id INTEGER REFERENCES cuentas_metodo(id),
      categoria_id INTEGER REFERENCES categorias_finanzas(id),
      deuda_id INTEGER REFERENCES deudas_prestamos(id) ON DELETE SET NULL,
      monto REAL NOT NULL,
      tipo TEXT NOT NULL CHECK (tipo IN ('INGRESO', 'GASTO', 'TRANSFERENCIA')),
      descripcion TEXT NOT NULL DEFAULT '',
      es_ajuste INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT UNIQUE,
      fecha_hora TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tx_fecha ON transacciones(fecha_hora DESC);
    CREATE INDEX IF NOT EXISTS idx_tx_cuenta ON transacciones(cuenta_id);
    CREATE INDEX IF NOT EXISTS idx_tx_deuda ON transacciones(deuda_id);

    CREATE TABLE IF NOT EXISTS contratos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      empresa TEXT NOT NULL,
      cargo TEXT NOT NULL,
      monto_mensual REAL NOT NULL,
      frecuencia_pago TEXT NOT NULL DEFAULT 'MENSUAL',
      dia_pago_1 INTEGER NOT NULL,
      dia_pago_2 INTEGER,
      fecha_inicio TEXT NOT NULL,
      duracion_meses INTEGER NOT NULL DEFAULT 12,
      cuenta_destino_id INTEGER REFERENCES cuentas_metodo(id),
      incluye_prestaciones INTEGER NOT NULL DEFAULT 0,
      valor_cesantias_estimado REAL NOT NULL DEFAULT 0,
      estado TEXT NOT NULL DEFAULT 'ACTIVO',
      creado_en TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gastos_fijos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      concepto TEXT NOT NULL,
      monto_mensual REAL NOT NULL,
      dia_pago INTEGER NOT NULL,
      cuenta_id INTEGER REFERENCES cuentas_metodo(id),
      categoria_id INTEGER REFERENCES categorias_finanzas(id),
      activo INTEGER NOT NULL DEFAULT 1
    );
  `);

  // Semilla inicial de configuración local y token MacroDroid
  const getCfg = db.prepare('SELECT valor FROM config_local WHERE clave = ?');
  const setCfg = db.prepare('INSERT OR REPLACE INTO config_local (clave, valor) VALUES (?, ?)');

  if (!getCfg.get('webhook_token')) {
    const token = `fl_${crypto.randomBytes(20).toString('hex')}`;
    setCfg.run('webhook_token', token);
  }
  if (!getCfg.get('nombre_usuario')) {
    setCfg.run('nombre_usuario', 'Kevyn');
  }
  if (!getCfg.get('llaves_propias')) {
    setCfg.run('llaves_propias', JSON.stringify(['@xma291']));
  }
  if (!getCfg.get('require_webhook_token')) {
    setCfg.run('require_webhook_token', 'false');
  }

  // Semilla de categorías por defecto si está vacía
  const catCount = db.prepare('SELECT COUNT(*) AS c FROM categorias_finanzas').get().c;
  if (catCount === 0) {
    const insCat = db.prepare('INSERT INTO categorias_finanzas (nombre, tipo) VALUES (?, ?)');
    for (const [nombre, tipo] of DEFAULT_CATEGORIAS) {
      insCat.run(nombre, tipo);
    }
  }

  // Semilla de cuenta Efectivo por defecto si está vacía
  const cuentaCount = db.prepare('SELECT COUNT(*) AS c FROM cuentas_metodo').get().c;
  if (cuentaCount === 0) {
    db.prepare(
      `INSERT INTO cuentas_metodo (nombre, tipo_cuenta, saldo_inicial, saldo_actual)
       VALUES ('Efectivo', 'EFECTIVO', 0, 0)`
    ).run();
  }

  return db;
}

export function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export function getConfig(db, clave, fallback = null) {
  const row = db.prepare('SELECT valor FROM config_local WHERE clave = ?').get(clave);
  return row ? row.valor : fallback;
}

export function setConfig(db, clave, valor) {
  db.prepare('INSERT OR REPLACE INTO config_local (clave, valor) VALUES (?, ?)').run(clave, String(valor));
}

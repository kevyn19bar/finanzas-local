import { hoyBogotaISO } from './fechaBogota.js';

export function calcularRendimientoDiarioEA(saldoInicial, tasaEA, dias, retencionPct = 0) {
  const saldo = Number(saldoInicial || 0);
  const ea = Number(tasaEA || 0);
  const n = Math.max(0, Math.floor(Number(dias || 0)));
  const ret = Math.min(100, Math.max(0, Number(retencionPct || 0)));

  if (saldo <= 0 || ea <= 0 || n === 0) {
    return { saldoFinal: Number(saldo.toFixed(2)), rendimientoNeto: 0, tasaDiariaNeta: 0 };
  }

  const tasaDiariaBruta = Math.pow(1 + ea / 100, 1 / 365) - 1;
  const tasaDiariaNeta = tasaDiariaBruta * (1 - ret / 100);
  const saldoFinalRaw = saldo * Math.pow(1 + tasaDiariaNeta, n);
  const saldoFinal = Math.round(saldoFinalRaw * 100) / 100;
  const rendimientoNeto = Math.round((saldoFinal - saldo) * 100) / 100;

  return { saldoFinal, rendimientoNeto, tasaDiariaNeta };
}

function diasEntreISOs(desdeISO, hastaISO) {
  const d1 = new Date(`${desdeISO}T00:00:00Z`);
  const d2 = new Date(`${hastaISO}T00:00:00Z`);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 0;
  return Math.max(0, Math.floor((d2.getTime() - d1.getTime()) / 86400000));
}

export function capitalizarInversionesPendientes(db) {
  const hoyISO = hoyBogotaISO();
  const rows = db
    .prepare(
      `SELECT id, saldo_actual, tasa_ea, retencion_pct, ultima_fecha_rendimiento
       FROM cuentas_metodo
       WHERE tipo_cuenta = 'INVERSION'
         AND COALESCE(tasa_ea, 0) > 0`
    )
    .all();

  const updSoloFecha = db.prepare('UPDATE cuentas_metodo SET ultima_fecha_rendimiento = ? WHERE id = ?');
  const updSaldoYFecha = db.prepare(
    'UPDATE cuentas_metodo SET saldo_actual = ?, ultima_fecha_rendimiento = ? WHERE id = ?'
  );

  for (const cuenta of rows) {
    const ultimaISO = cuenta.ultima_fecha_rendimiento ? String(cuenta.ultima_fecha_rendimiento).slice(0, 10) : null;
    if (!ultimaISO) {
      updSoloFecha.run(hoyISO, cuenta.id);
      continue;
    }

    const dias = diasEntreISOs(ultimaISO, hoyISO);
    if (dias <= 0) continue;

    const { saldoFinal, rendimientoNeto } = calcularRendimientoDiarioEA(
      cuenta.saldo_actual,
      cuenta.tasa_ea,
      dias,
      cuenta.retencion_pct
    );

    if (rendimientoNeto > 0) {
      updSaldoYFecha.run(saldoFinal, hoyISO, cuenta.id);
    } else {
      updSoloFecha.run(hoyISO, cuenta.id);
    }
  }
}

import { useState } from 'react';
import { api } from '../../services/api';
import {
  Plus, Trash2, CheckCircle2, Building2, ShieldCheck, Briefcase,
  HandCoins, Pencil, History, AlertTriangle, ChevronDown, ChevronUp
} from 'lucide-react';
import { formatearFechaSolo, hoyBogotaISO } from '../../utils/fechaBogota';

export default function CompromisosSection({
  contratos,
  gastosFijos,
  deudas,
  procesando,
  formatoCOP,
  onAbrirNuevoFijo,
  onPagarFijo,
  onEliminarFijo,
  onAbrirNuevoContrato,
  onAbrirCobrarContrato,
  onEliminarContrato,
  onAbrirNuevaDeuda,
  onAbrirEditarDeuda,
  onAbrirAbonarDeuda,
  onEliminarDeuda,
}) {
  const [filtroDeuda, setFiltroDeuda] = useState('PENDIENTES'); // 'PENDIENTES' | 'POR_PAGAR' | 'POR_COBRAR' | 'PAGADAS'
  const [historialAbiertoId, setHistorialAbiertoId] = useState(null);
  const [historialItems, setHistorialItems] = useState([]);
  const [cargandoHist, setCargandoHist] = useState(false);

  const hoyISO = hoyBogotaISO();

  const totalIngresoContratos = contratos
    .filter((c) => c.estado === 'ACTIVO')
    .reduce((acc, c) => acc + Number(c.monto_mensual), 0);
  const totalGastosFijos = gastosFijos.reduce((acc, g) => acc + Number(g.monto_mensual), 0);
  const flujoLibreReal = totalIngresoContratos - totalGastosFijos;

  const totalDebo = deudas
    .filter((d) => d.tipo === 'POR_PAGAR' && d.estado === 'PENDIENTE')
    .reduce((acc, d) => acc + Number(d.monto_pendiente || 0), 0);
  const totalMeDeben = deudas
    .filter((d) => d.tipo === 'POR_COBRAR' && d.estado === 'PENDIENTE')
    .reduce((acc, d) => acc + Number(d.monto_pendiente || 0), 0);
  const balanceDeudas = totalMeDeben - totalDebo;

  const deudasFiltradas = deudas.filter((d) => {
    if (filtroDeuda === 'PENDIENTES') return d.estado === 'PENDIENTE';
    if (filtroDeuda === 'POR_PAGAR') return d.tipo === 'POR_PAGAR' && d.estado === 'PENDIENTE';
    if (filtroDeuda === 'POR_COBRAR') return d.tipo === 'POR_COBRAR' && d.estado === 'PENDIENTE';
    return d.estado === 'PAGADO';
  });

  const toggleHistorial = async (deudaId) => {
    if (historialAbiertoId === deudaId) {
      setHistorialAbiertoId(null);
      return;
    }
    setHistorialAbiertoId(deudaId);
    setCargandoHist(true);
    try {
      const rows = await api.get(`/finanzas/deudas/${deudaId}/historial`);
      setHistorialItems(rows || []);
    } catch {
      setHistorialItems([]);
    } finally {
      setCargandoHist(false);
    }
  };

  const estadoVencimiento = (fechaLimite, estado) => {
    if (!fechaLimite || estado === 'PAGADO') return null;
    const fISO = String(fechaLimite).slice(0, 10);
    if (fISO < hoyISO) return { label: 'Vencida', clase: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
    const diffMs = new Date(`${fISO}T00:00:00`) - new Date(`${hoyISO}T00:00:00`);
    const dias = Math.round(diffMs / 86400000);
    if (dias <= 5) return { label: dias === 0 ? 'Vence hoy' : `En ${dias}d`, clase: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
    return null;
  };

  return (
    <div className="space-y-4">
      {/* Resumen Presupuesto Base Mensual */}
      <div className="bg-slate-900 p-4 rounded-3xl border border-slate-800 space-y-2.5">
        <span className="text-[11px] font-bold uppercase text-slate-400 block">Presupuesto Base Mensual</span>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="bg-slate-950/60 p-2.5 rounded-xl">
            <span className="text-[10px] text-slate-400 block">Contratos</span>
            <span className="font-extrabold text-emerald-400 semantic-income">{formatoCOP(totalIngresoContratos)}</span>
          </div>
          <div className="bg-slate-950/60 p-2.5 rounded-xl">
            <span className="text-[10px] text-slate-400 block">Gastos Fijos</span>
            <span className="font-extrabold text-rose-400">-{formatoCOP(totalGastosFijos)}</span>
          </div>
          <div className="bg-slate-950/60 p-2.5 rounded-xl">
            <span className="text-[10px] text-slate-400 block">Libre Real</span>
            <span className={`font-extrabold ${flujoLibreReal >= 0 ? 'text-cyan-400' : 'text-rose-400'}`}>
              {formatoCOP(flujoLibreReal)}
            </span>
          </div>
        </div>
      </div>

      {/* BLOQUE 1: GASTOS FIJOS */}
      <div className="space-y-2">
        <div className="flex justify-between items-center">
          <h3 className="text-xs font-bold uppercase text-slate-300">Gastos Fijos Mensuales</h3>
          <button
            type="button"
            onClick={onAbrirNuevoFijo}
            className="bg-emerald-500 text-slate-950 font-bold text-[11px] px-2.5 py-1.5 rounded-xl flex items-center gap-1"
          >
            <Plus size={13} /> Gasto Fijo
          </button>
        </div>

        {gastosFijos.length === 0 ? (
          <p className="bg-slate-900 p-4 rounded-2xl border border-slate-800 text-xs text-slate-400 text-center">
            Registra tus obligaciones fijas (Arriendo, Mercado, Transporte, Internet).
          </p>
        ) : (
          gastosFijos.map((gf) => (
            <div key={gf.id} className="bg-slate-900 p-3.5 rounded-2xl border border-slate-800 space-y-2.5">
              <div className="flex justify-between items-start">
                <div>
                  <h4 className="text-sm font-bold text-white">{gf.concepto}</h4>
                  <p className="text-[11px] text-slate-400">
                    Día {gf.dia_pago} de cada mes • {gf.cuenta_nombre || 'Cuenta'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-rose-400">{formatoCOP(gf.monto_mensual)}</span>
                  <button
                    type="button"
                    onClick={() => onEliminarFijo(gf.id)}
                    className="text-slate-500 hover:text-rose-400 p-1"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <button
                type="button"
                disabled={procesando}
                onClick={() => onPagarFijo(gf)}
                className="w-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-bold py-2 rounded-xl text-xs disabled:opacity-60"
              >
                Registrar Pago de este Mes ({formatoCOP(gf.monto_mensual)})
              </button>
            </div>
          ))
        )}
      </div>

      {/* BLOQUE 2: CONTRATOS */}
      <div className="space-y-2 pt-2 border-t border-slate-800">
        <div className="flex justify-between items-center">
          <h3 className="text-xs font-bold uppercase text-slate-300">Contratos Activos</h3>
          <button
            type="button"
            onClick={onAbrirNuevoContrato}
            className="bg-emerald-500 text-slate-950 font-bold text-[11px] px-2.5 py-1.5 rounded-xl flex items-center gap-1"
          >
            <Plus size={13} /> Contrato
          </button>
        </div>

        {contratos.length === 0 ? (
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 text-center space-y-1">
            <Briefcase size={20} className="mx-auto text-slate-500" />
            <p className="text-xs text-slate-400">Sin contratos registrados.</p>
          </div>
        ) : (
          contratos.map((ct) => {
            const totalContrato = Number(ct.monto_mensual) * Number(ct.duracion_meses);
            const cuota = ct.frecuencia_pago === 'QUINCENAL' ? Number(ct.monto_mensual) / 2 : Number(ct.monto_mensual);
            return (
              <div key={ct.id} className="bg-slate-900 p-4 rounded-3xl border border-slate-800 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-cyan-400 flex items-center gap-1">
                      <Building2 size={11} /> {ct.empresa}
                    </span>
                    <h4 className="text-base font-extrabold text-white">{ct.cargo}</h4>
                    <p className="text-xs text-slate-400">
                      {ct.duracion_meses} meses • Pago {ct.frecuencia_pago.toLowerCase()} ({ct.cuenta_nombre})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEliminarContrato(ct.id)}
                    className="text-slate-500 hover:text-rose-400 p-1"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-slate-950/60 p-3 rounded-2xl text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Pago Mensual</span>
                    <span className="font-extrabold text-emerald-400 semantic-income">{formatoCOP(ct.monto_mensual)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Proyectado ({ct.duracion_meses}m)</span>
                    <span className="font-extrabold text-white">{formatoCOP(totalContrato)}</span>
                  </div>
                </div>

                {ct.incluye_prestaciones && (
                  <div className="flex items-center justify-between bg-amber-500/10 border border-amber-500/20 px-3 py-2 rounded-xl text-xs">
                    <span className="text-amber-300 flex items-center gap-1.5">
                      <ShieldCheck size={14} /> Provisión Cesantías / Pensión
                    </span>
                    <span className="font-bold text-amber-200">{formatoCOP(ct.valor_cesantias_estimado)}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onAbrirCobrarContrato(ct, cuota)}
                  className="w-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 size={15} /> Confirmar Pago Recibido ({formatoCOP(cuota)})
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* BLOQUE 3: DEUDAS Y PRÉSTAMOS (MEJORADO) */}
      <div className="space-y-3 pt-2 border-t border-slate-800">
        <div className="flex justify-between items-center">
          <h3 className="text-xs font-bold uppercase text-slate-300">Préstamos y Deudas</h3>
          <button
            type="button"
            onClick={onAbrirNuevaDeuda}
            className="bg-emerald-500 text-slate-950 font-bold text-[11px] px-2.5 py-1.5 rounded-xl flex items-center gap-1"
          >
            <Plus size={13} /> Deuda / Préstamo
          </button>
        </div>

        {/* Resumen Consolidado de Deudas */}
        {deudas.length > 0 && (
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="bg-slate-900 p-2.5 rounded-2xl border border-amber-500/20">
              <span className="text-[10px] text-slate-400 block">Total que debo</span>
              <span className="font-extrabold text-amber-300">{formatoCOP(totalDebo)}</span>
            </div>
            <div className="bg-slate-900 p-2.5 rounded-2xl border border-cyan-500/20">
              <span className="text-[10px] text-slate-400 block">Me deben</span>
              <span className="font-extrabold text-cyan-300">{formatoCOP(totalMeDeben)}</span>
            </div>
            <div className="bg-slate-900 p-2.5 rounded-2xl border border-slate-800">
              <span className="text-[10px] text-slate-400 block">Balance</span>
              <span className={`font-extrabold ${balanceDeudas >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {balanceDeudas >= 0 ? '+' : ''}
                {formatoCOP(balanceDeudas)}
              </span>
            </div>
          </div>
        )}

        {/* Filtros rápidos */}
        {deudas.length > 0 && (
          <div className="grid grid-cols-4 gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 text-[10px] font-bold">
            {[
              { id: 'PENDIENTES', label: 'Activas' },
              { id: 'POR_PAGAR', label: 'Debo' },
              { id: 'POR_COBRAR', label: 'Me deben' },
              { id: 'PAGADAS', label: 'Pagadas' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroDeuda(f.id)}
                className={`py-1.5 rounded-lg ${
                  filtroDeuda === f.id ? 'bg-slate-700 text-white' : 'text-slate-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {deudasFiltradas.length === 0 ? (
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 text-center space-y-1">
            <HandCoins size={20} className="mx-auto text-slate-500" />
            <p className="text-xs text-slate-400">
              {deudas.length === 0 ? 'Sin préstamos ni deudas pendientes.' : 'No hay registros en este filtro.'}
            </p>
          </div>
        ) : (
          deudasFiltradas.map((d) => {
            const totalOrig = Math.max(1, Number(d.monto_total || 0));
            const pendiente = Math.max(0, Number(d.monto_pendiente || 0));
            const abonado = Math.max(0, totalOrig - pendiente);
            const pctPagado = Math.min(100, Math.round((abonado / totalOrig) * 100));
            const alertaVenc = estadoVencimiento(d.fecha_limite, d.estado);
            const abiertoHist = historialAbiertoId === d.id;

            return (
              <div key={d.id} className="bg-slate-900 p-4 rounded-2xl border border-slate-800 space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          d.tipo === 'POR_COBRAR' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {d.tipo === 'POR_COBRAR' ? 'Me deben' : 'Debo pagar'}
                      </span>
                      {Number(d.tasa_interes_mensual) > 0 && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300">
                          {d.tasa_interes_mensual}% mes
                        </span>
                      )}
                      {Number(d.numero_cuotas) > 1 && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          Cuota {d.cuotas_pagadas || 0}/{d.numero_cuotas}
                        </span>
                      )}
                      {alertaVenc && (
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 ${alertaVenc.clase}`}>
                          <AlertTriangle size={10} /> {alertaVenc.label}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-white mt-1.5 truncate">{d.persona_entidad}</h4>
                    {d.concepto && <p className="text-xs text-slate-400">{d.concepto}</p>}
                    {d.fecha_limite && (
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Fecha límite: {formatearFechaSolo(d.fecha_limite)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-start gap-1 shrink-0">
                    <div className="text-right mr-1">
                      <span className="text-[10px] text-slate-400 block">Pendiente</span>
                      <span className="text-sm font-extrabold text-white">{formatoCOP(pendiente)}</span>
                      <span className="text-[9px] text-slate-500 block">de {formatoCOP(totalOrig)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAbrirEditarDeuda(d)}
                      className="text-slate-400 hover:text-white p-1"
                      title="Editar deuda/préstamo"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEliminarDeuda(d.id)}
                      className="text-slate-500 hover:text-rose-400 p-1"
                      title="Eliminar deuda/préstamo"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Barra de progreso */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Abonado: {formatoCOP(abonado)}</span>
                    <span className="font-bold text-emerald-400">{pctPagado}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${d.tipo === 'POR_COBRAR' ? 'bg-cyan-400' : 'bg-emerald-400'}`}
                      style={{ width: `${pctPagado}%` }}
                    />
                  </div>
                </div>

                {/* Acciones */}
                <div className="flex gap-1.5">
                  {d.estado === 'PENDIENTE' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onAbrirAbonarDeuda(d, null)}
                        className="flex-1 bg-slate-800 hover:bg-slate-700 text-xs font-bold text-emerald-300 py-2 rounded-xl border border-slate-700"
                      >
                        {d.tipo === 'POR_COBRAR' ? 'Registrar Cobro' : 'Abonar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onAbrirAbonarDeuda(d, pendiente)}
                        className="bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-bold text-emerald-300 px-3 py-2 rounded-xl border border-emerald-500/30"
                      >
                        Saldar Todo
                      </button>
                    </>
                  ) : (
                    <div className="flex-1 text-center text-xs font-bold text-emerald-400 bg-emerald-500/10 py-1.5 rounded-xl border border-emerald-500/20">
                      Saldada 100%
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleHistorial(d.id)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-2.5 py-2 rounded-xl border border-slate-700 text-[11px] flex items-center gap-1"
                    title="Ver historial de abonos"
                  >
                    <History size={13} />
                    {Number(d.cantidad_abonos || 0) > 0 && <span>{d.cantidad_abonos}</span>}
                    {abiertoHist ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>
                </div>

                {/* Historial desplegable */}
                {abiertoHist && (
                  <div className="bg-slate-950/70 rounded-xl p-2.5 border border-slate-800 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Historial de abonos</span>
                    {cargandoHist ? (
                      <p className="text-[11px] text-slate-400">Cargando...</p>
                    ) : historialItems.length === 0 ? (
                      <p className="text-[11px] text-slate-500">Aún no hay abonos registrados.</p>
                    ) : (
                      historialItems.map((h) => (
                        <div key={h.id} className="flex justify-between items-center text-[11px] border-t border-slate-800/80 pt-1.5 first:border-0 first:pt-0">
                          <div>
                            <p className="text-slate-200 font-medium">{h.descripcion}</p>
                            <p className="text-[10px] text-slate-500">
                              {formatearFechaSolo(h.fecha_hora)} • {h.cuenta_nombre || 'Cuenta'}
                            </p>
                          </div>
                          <span className="font-bold text-emerald-400">{formatoCOP(h.monto)}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

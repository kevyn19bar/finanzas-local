import { PiggyBank, Plus, Pencil, RefreshCw, TrendingUp } from 'lucide-react';

export default function InversionesSection({
  cuentasInversion,
  formatoCOP,
  onNuevaInversion,
  onEditarInversion,
  onMicroAjuste,
}) {
  const totalCapital = cuentasInversion.reduce((acc, c) => acc + Number(c.saldo_actual || 0), 0);

  const calcularProyeccion = (c) => {
    const saldo = Number(c.saldo_actual || 0);
    const ea = Number(c.tasa_ea || 0);
    const ret = Number(c.retencion_pct || 0);
    if (saldo <= 0 || ea <= 0) return { diario: 0, mensual: 0 };
    const rDiario = (Math.pow(1 + ea / 100, 1 / 365) - 1) * (1 - ret / 100);
    const diario = saldo * rDiario;
    const mensual = saldo * (Math.pow(1 + rDiario, 30) - 1);
    return { diario, mensual };
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between bg-indigo-950/35 border border-indigo-500/30 p-4 rounded-3xl">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 block">
            Patrimonio en Inversiones / Cajitas
          </span>
          <p className="text-2xl font-extrabold text-white mt-0.5">{formatoCOP(totalCapital)}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            Separado de tus cuentas líquidas • Capitalización diaria automática
          </p>
        </div>
        <button
          type="button"
          onClick={onNuevaInversion}
          className="bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-extrabold px-3 py-2 rounded-xl text-xs flex items-center gap-1 shrink-0 transition"
        >
          <Plus size={14} /> Nueva
        </button>
      </div>

      {cuentasInversion.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-2">
          <PiggyBank size={28} className="text-indigo-400 mx-auto" />
          <p className="text-xs text-slate-300 font-semibold">No tienes cuentas de inversión registradas</p>
          <p className="text-[11px] text-slate-500">
            Crea tus Cajitas Nu, fondos o CDTs con su tasa EA para ver el crecimiento diario automático.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {cuentasInversion.map((c) => {
            const { diario, mensual } = calcularProyeccion(c);
            const ea = Number(c.tasa_ea || 0);
            const ret = Number(c.retencion_pct || 0);

            return (
              <div
                key={c.id}
                className="bg-slate-900 border border-indigo-500/25 rounded-3xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-2xl bg-indigo-500/15 text-indigo-300 shrink-0">
                      <PiggyBank size={18} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-extrabold text-white truncate">{c.nombre}</h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        {ea > 0 && (
                          <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                            {ea}% EA
                          </span>
                        )}
                        {ret > 0 && (
                          <span className="text-[10px] font-semibold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full">
                            Retención {ret}%
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-extrabold text-indigo-200">{formatoCOP(c.saldo_actual)}</p>
                    {c.ultima_fecha_rendimiento && (
                      <span className="text-[9px] text-slate-500 block">
                        Act: {String(c.ultima_fecha_rendimiento).slice(0, 10)}
                      </span>
                    )}
                  </div>
                </div>

                {ea > 0 && (
                  <div className="grid grid-cols-2 gap-2 bg-slate-950/60 border border-slate-800 rounded-2xl p-2.5 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <TrendingUp size={13} className="text-emerald-400 shrink-0" />
                      <div>
                        <span className="text-slate-400 text-[10px] block">Rendimiento / día</span>
                        <span className="font-bold text-emerald-300">+{formatoCOP(diario)}</span>
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[10px] block">Estimado 30 días</span>
                      <span className="font-bold text-indigo-300">+{formatoCOP(mensual)}</span>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onMicroAjuste(c)}
                    className="flex-1 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 font-bold py-2 rounded-xl text-[11px] flex items-center justify-center gap-1.5 transition"
                  >
                    <RefreshCw size={12} /> Calibrar / Micro-ajuste
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditarInversion(c)}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-[11px] font-bold flex items-center gap-1 transition"
                  >
                    <Pencil size={12} /> Editar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

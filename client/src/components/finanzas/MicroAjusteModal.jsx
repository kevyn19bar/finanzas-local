import { useState } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { useFeedback } from '../ui/feedbackStore';

export default function MicroAjusteModal({ cuenta, formatoCOP, onCerrar, onAplicado }) {
  const { toast } = useFeedback();
  const [modo, setModo] = useState('DELTA'); // DELTA (+4.58 / -1200) | SALDO_REAL (50061.27)
  const [delta, setDelta] = useState('');
  const [saldoReal, setSaldoReal] = useState(String(cuenta?.saldo_actual ?? ''));
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);

  const aplicar = async (e) => {
    e.preventDefault();
    if (guardando || !cuenta) return;
    setGuardando(true);
    try {
      const payload =
        modo === 'DELTA'
          ? { delta: Number(String(delta).replace(',', '.')), nota }
          : { saldo_real: Number(String(saldoReal).replace(',', '.')), nota };

      const res = await api.post(`/finanzas/cuentas/${cuenta.id}/reconciliar`, payload);
      toast(
        res.diferencia === 0
          ? 'El saldo ya coincide exactamente.'
          : `Micro-ajuste aplicado (${res.diferencia > 0 ? '+' : ''}${formatoCOP(res.diferencia)}).`,
        'success'
      );
      onAplicado();
      onCerrar();
    } catch (err) {
      toast(`Error aplicando micro-ajuste: ${err.message}`, 'error');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={aplicar}
        className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-3.5 shadow-2xl"
      >
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <RefreshCw size={15} className="text-amber-400" /> Micro-ajuste ({cuenta?.nombre})
          </h3>
          <button type="button" onClick={onCerrar} className="text-slate-400 hover:text-white">
            <X size={16} />
          </button>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed">
          Saldo actual: <strong className="text-white">{formatoCOP(cuenta?.saldo_actual)}</strong>. Este ajuste
          corrige comisiones pequeñas o centavos de intereses{' '}
          <strong className="text-emerald-300">sin ensuciar tu calendario ni tu flujo mensual</strong>.
        </p>

        <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setModo('DELTA')}
            className={`py-1.5 rounded-lg transition ${
              modo === 'DELTA' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sumar / Restar (+/-)
          </button>
          <button
            type="button"
            onClick={() => setModo('SALDO_REAL')}
            className={`py-1.5 rounded-lg transition ${
              modo === 'SALDO_REAL' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            Fijar Saldo Exacto
          </button>
        </div>

        {modo === 'DELTA' ? (
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">
              Diferencia (usa negativo para comisión, ej. -450 o +4.58)
            </label>
            <input
              type="number"
              step="0.01"
              placeholder="Ej: 4.58 o -230"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white font-bold"
            />
          </div>
        ) : (
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">
              Saldo exacto en tu banco / app (acepta centavos, ej. 50061.27)
            </label>
            <input
              type="number"
              step="0.01"
              value={saldoReal}
              onChange={(e) => setSaldoReal(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white font-bold"
            />
          </div>
        )}

        <input
          type="text"
          placeholder="Nota breve opcional (ej: Intereses ahorros, comisión)"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
        />

        <button
          type="submit"
          disabled={guardando}
          className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold py-2.5 rounded-xl text-xs transition disabled:opacity-50"
        >
          {guardando ? 'Aplicando...' : 'Aplicar Micro-ajuste'}
        </button>
      </form>
    </div>
  );
}

import { useState, useEffect } from 'react';
import { X, Link2, PlusCircle } from 'lucide-react';
import { api } from '../../services/api';
import DarkSelect from '../ui/DarkSelect';
import { useFeedback } from '../ui/feedbackStore';

export default function AbonoDeudaModal({
  deuda,
  montoInicial = '',
  cuentas,
  etiquetaCuenta,
  formatoCOP,
  onCerrar,
  onGuardado,
}) {
  const { toast } = useFeedback();
  const [modo, setModo] = useState('VINCULAR'); // VINCULAR | MANUAL
  const [disponibles, setDisponibles] = useState([]);
  const [cargandoTx, setCargandoTx] = useState(true);
  const [txSeleccionadaId, setTxSeleccionadaId] = useState('');

  // Modo manual
  const [cuentaId, setCuentaId] = useState(cuentas[0]?.id || '');
  const [monto, setMonto] = useState(montoInicial || String(deuda?.monto_pendiente || ''));
  const [nota, setNota] = useState('');
  const [procesando, setProcesando] = useState(false);

  const tipoRequerido = deuda?.tipo === 'POR_COBRAR' ? 'INGRESO' : 'GASTO';

  useEffect(() => {
    let activo = true;
    api
      .get(`/finanzas/transacciones-disponibles?tipo=${tipoRequerido}`)
      .then((rows) => {
        if (!activo) return;
        const lista = Array.isArray(rows) ? rows : [];
        setDisponibles(lista);
        if (lista.length > 0) {
          setTxSeleccionadaId(String(lista[0].id));
        } else {
          setModo('MANUAL');
        }
      })
      .catch(() => {
        if (activo) setModo('MANUAL');
      })
      .finally(() => {
        if (activo) setCargandoTx(false);
      });
    return () => {
      activo = false;
    };
  }, [tipoRequerido]);

  const confirmar = async (e) => {
    e.preventDefault();
    if (procesando) return;
    setProcesando(true);
    try {
      if (modo === 'VINCULAR') {
        if (!txSeleccionadaId) {
          toast('Selecciona el movimiento ya registrado.', 'error');
          setProcesando(false);
          return;
        }
        await api.post(`/finanzas/deudas/${deuda.id}/abonar`, {
          transaccion_id: Number(txSeleccionadaId),
        });
        toast('Movimiento vinculado al préstamo sin duplicar saldo.', 'success');
      } else {
        await api.post(`/finanzas/deudas/${deuda.id}/abonar`, {
          monto_abono: Number(monto),
          cuenta_id: Number(cuentaId),
          nota,
        });
        toast('Abono manual registrado y saldo actualizado.', 'success');
      }
      onGuardado();
      onCerrar();
    } catch (err) {
      toast(`Error al registrar abono: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={confirmar}
        className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-3.5 shadow-2xl"
      >
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-bold text-white">Abonar ({deuda.persona_entidad})</h3>
          <button type="button" onClick={onCerrar} className="text-slate-400 hover:text-white">
            <X size={16} />
          </button>
        </div>

        <p className="text-[11px] text-slate-400">
          Pendiente actual: <strong className="text-white">{formatoCOP(deuda.monto_pendiente)}</strong>
        </p>

        {/* Selector de modo: evitar doble ingreso */}
        <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setModo('VINCULAR')}
            className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 transition ${
              modo === 'VINCULAR' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Link2 size={12} /> Ya registrado
          </button>
          <button
            type="button"
            onClick={() => setModo('MANUAL')}
            className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 transition ${
              modo === 'MANUAL' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <PlusCircle size={12} /> Nuevo pago
          </button>
        </div>

        {modo === 'VINCULAR' ? (
          <div className="space-y-2">
            <p className="text-[10px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-2">
              Usa esta opción si el pago ya entró automáticamente por Gmail o ya lo registraste en Movimientos.
              <strong> No volverá a sumar ni restar tu saldo.</strong>
            </p>
            {cargandoTx ? (
              <p className="text-xs text-slate-400 text-center py-3">Buscando movimientos disponibles...</p>
            ) : disponibles.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-3">
                No hay movimientos de tipo {tipoRequerido} sin vincular. Usa &quot;Nuevo pago&quot;.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {disponibles.map((tx) => {
                  const sel = String(tx.id) === String(txSeleccionadaId);
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => setTxSeleccionadaId(String(tx.id))}
                      className={`w-full text-left p-2.5 rounded-xl border transition ${
                        sel
                          ? 'bg-emerald-500/15 border-emerald-400 text-white'
                          : 'bg-slate-800/70 border-slate-700/70 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-xs font-bold truncate">
                          {tx.descripcion || tx.cuenta_nombre}
                        </span>
                        <span className="text-xs font-extrabold text-emerald-300 shrink-0">
                          {formatoCOP(tx.monto)}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 block mt-0.5">
                        {tx.cuenta_nombre} • {String(tx.fecha_hora || '').slice(0, 10)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <DarkSelect
              label="Cuenta afectada"
              value={cuentaId}
              onChange={setCuentaId}
              options={cuentas.map((c) => ({ value: c.id, label: etiquetaCuenta(c) }))}
            />
            <input
              type="number"
              step="0.01"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white font-bold"
            />
            <input
              type="text"
              placeholder="Nota del abono (ej: Cuota 2, Efectivo)"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={procesando || (modo === 'VINCULAR' && !txSeleccionadaId)}
          className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold py-2.5 rounded-xl text-xs transition disabled:opacity-50"
        >
          {procesando
            ? 'Procesando...'
            : modo === 'VINCULAR'
            ? 'Vincular sin Duplicar Saldo'
            : 'Registrar Pago y Actualizar Saldo'}
        </button>
      </form>
    </div>
  );
}

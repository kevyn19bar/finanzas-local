import { useState, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { FeedbackContext } from './feedbackStore';

export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  const toast = useCallback((mensaje, tipo = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, mensaje, tipo }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const confirmar = useCallback((titulo, mensaje) => {
    return new Promise((resolve) => {
      setConfirmState({ titulo, mensaje, resolve });
    });
  }, []);

  const cerrarConfirm = (respuesta) => {
    if (confirmState?.resolve) confirmState.resolve(respuesta);
    setConfirmState(null);
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirmar }}>
      {children}

      {/* Contenedor de Toasts */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[92%] max-w-md space-y-2 pointer-events-none">
        {toasts.map((t) => {
          const estilos =
            t.tipo === 'error'
              ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
              : t.tipo === 'success'
              ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
              : 'bg-slate-900/95 border-slate-700 text-slate-100';
          const Icono = t.tipo === 'error' ? AlertTriangle : t.tipo === 'success' ? CheckCircle2 : Info;

          return (
            <div
              key={t.id}
              className={`pointer-events-auto border rounded-2xl px-3.5 py-2.5 shadow-2xl backdrop-blur flex items-start gap-2.5 text-xs ${estilos}`}
            >
              <Icono size={15} className="shrink-0 mt-0.5" />
              <span className="flex-1 leading-snug">{t.mensaje}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-70 hover:opacity-100"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Modal de Confirmación no bloqueante */}
      {confirmState && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-xs w-full p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-white">{confirmState.titulo}</h3>
              {confirmState.mensaje && <p className="text-xs text-slate-400">{confirmState.mensaje}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => cerrarConfirm(false)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-2.5 rounded-xl text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => cerrarConfirm(true)}
                className="bg-rose-500 hover:bg-rose-600 text-white font-bold py-2.5 rounded-xl text-xs"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

import { useEffect, useRef, useState } from 'react';
import FinanzasTab from './components/FinanzasTab';
import { Download, Upload, Smartphone } from 'lucide-react';
import { aplicarPreferenciasDOM, obtenerPreferenciasLocal } from './utils/themeEngine';
import { api } from './services/api';
import { useFeedback } from './components/ui/feedbackStore';

export default function App() {
  const { toast, confirmar } = useFeedback();
  const [nombreUsuario, setNombreUsuario] = useState('Kevyn');
  const [reloadKey, setReloadKey] = useState(0);
  const fileInputRef = useRef(null);

  useEffect(() => {
    aplicarPreferenciasDOM(obtenerPreferenciasLocal());
    api
      .get('/finanzas/config')
      .then((cfg) => {
        if (cfg?.nombre_usuario) setNombreUsuario(cfg.nombre_usuario);
      })
      .catch(() => {});
  }, []);

  const exportarBackup = async () => {
    try {
      const data = await api.get('/finanzas/backup/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `finanzas-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Backup JSON descargado.', 'success');
    } catch (err) {
      toast(`Error exportando backup: ${err.message}`, 'error');
    }
  };

  const importarBackup = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ok = await confirmar({
      titulo: 'Restaurar backup local',
      mensaje: 'Esto reemplazará todas tus cuentas y transacciones actuales en SQLite por las del archivo seleccionado.',
      textoConfirmar: 'Restaurar',
    });
    if (!ok) return;

    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await api.post('/finanzas/backup/import', json);
      toast(`Backup restaurado (${res.cuentas} cuentas, ${res.transacciones} movimientos).`, 'success');
      setReloadKey((k) => k + 1);
    } catch (err) {
      toast(`Error restaurando backup: ${err.message}`, 'error');
    }
  };

  return (
    <div className="min-h-screen app-bg-surface text-white max-w-2xl mx-auto relative">
      <header className="px-4 py-4 flex justify-between items-center border-b border-slate-900 sticky top-0 app-bg-header backdrop-blur z-10">
        <div className="flex items-center gap-2.5">
          <img
            src="/icon-192.png"
            alt="Finanzas Local"
            className="w-9 h-9 rounded-2xl border border-emerald-500/30 object-cover shrink-0"
          />
          <div>
            <h1 className="text-base font-bold text-emerald-400 flex items-center gap-1.5">
              Finanzas Local
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 inline-flex items-center gap-1">
                <Smartphone size={10} /> 100% Offline
              </span>
            </h1>
            <p className="text-[11px] text-slate-400">SQLite + MacroDroid · {nombreUsuario}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportarBackup}
            className="bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 p-2.5 rounded-2xl transition"
            title="Descargar backup JSON"
          >
            <Download size={16} />
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 p-2.5 rounded-2xl transition"
            title="Restaurar backup JSON"
          >
            <Upload size={16} />
          </button>
          <input ref={fileInputRef} type="file" accept="application/json" className="hidden" onChange={importarBackup} />
        </div>
      </header>

      <main className="app-density-pad">
        <FinanzasTab key={reloadKey} />
      </main>
    </div>
  );
}

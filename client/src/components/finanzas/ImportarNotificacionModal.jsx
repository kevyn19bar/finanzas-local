import { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { useFeedback } from '../ui/feedbackStore';
import { X, Sparkles, Copy, Check, Smartphone, KeyRound, RefreshCw, Zap, Bell, HardDriveDownload } from 'lucide-react';

export default function ImportarNotificacionModal({
  abierto = true,
  onCerrar,
  onDetectado,
  onPrecargarMovimiento,
  onAutoRegistrado,
}) {
  const { toast } = useFeedback();
  const [modo, setModo] = useState('MACRODROID'); // 'MACRODROID' | 'PEGAR'
  const [texto, setTexto] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [copiadoId, setCopiadoId] = useState('');
  const [config, setConfig] = useState({
    webhook_token: '',
    require_webhook_token: false,
    llaves_propias: ['@xma291'],
  });
  const [llavesInput, setLlavesInput] = useState('@xma291');
  const [guardandoCfg, setGuardandoCfg] = useState(false);

  const baseLocal = 'http://127.0.0.1:3000';

  useEffect(() => {
    if (!abierto || modo !== 'MACRODROID') return;
    api
      .get('/finanzas/config')
      .then((res) => {
        if (res) {
          setConfig(res);
          setLlavesInput((res.llaves_propias || []).join(', '));
        }
      })
      .catch(() => {});
  }, [abierto, modo]);

  if (!abierto) return null;

  const copiar = async (id, contenido, etiqueta) => {
    try {
      await navigator.clipboard.writeText(contenido);
      setCopiadoId(id);
      toast(`${etiqueta} copiado.`, 'success');
      setTimeout(() => setCopiadoId(''), 1800);
    } catch {
      toast('No se pudo copiar automáticamente.', 'error');
    }
  };

  const guardarConfig = async (extra = {}) => {
    setGuardandoCfg(true);
    try {
      const llaves = llavesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.put('/finanzas/config', {
        llaves_propias: llaves,
        require_webhook_token: config.require_webhook_token,
        ...extra,
      });
      setConfig(res);
      toast('Configuración local actualizada.', 'success');
    } catch (err) {
      toast(`Error guardando config: ${err.message}`, 'error');
    } finally {
      setGuardandoCfg(false);
    }
  };

  const analizar = async (autoRegistrar) => {
    if (!texto.trim()) return toast('Pega el texto de la notificación o SMS bancario.', 'info');
    setProcesando(true);
    try {
      const res = await api.post('/finanzas/importar-notificacion', {
        texto: texto.trim(),
        auto_registrar: autoRegistrar,
      });

      if (autoRegistrar) {
        toast(
          res.duplicada ? 'Notificación ya estaba registrada (idempotente).' : 'Movimiento registrado automáticamente.',
          'success'
        );
        setTexto('');
        onAutoRegistrado?.();
        onCerrar();
      } else {
        onDetectado?.(res);
        onPrecargarMovimiento?.(res);
        setTexto('');
        onCerrar();
      }
    } catch (err) {
      toast(err.message || 'No se pudo analizar la notificación', 'error');
    } finally {
      setProcesando(false);
    }
  };

  const urlBancos = `${baseLocal}/api/finanzas/importar-notificacion?auto_registrar=true`;
  const bodyBancos = 'APP: {not_app_name}\nTITULO: {not_title}\nTEXTO: {notification}\nEXTRA: {not_text_big}';
  const bodyGastoRapido = '{"monto": "{lv=monto}", "descripcion": "{lv=desc}", "cuenta": "EFECTIVO", "tipo": "GASTO"}';

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex justify-between items-center border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Smartphone size={18} className="text-emerald-400" />
              Automatización Local + MacroDroid
            </h3>
            <p className="text-[11px] text-slate-400">100% offline en Termux (127.0.0.1:3000) · Sin internet</p>
          </div>
          <button onClick={onCerrar} className="text-slate-400 hover:text-white p-1">
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setModo('PEGAR')}
            className={`py-2 rounded-lg text-xs font-semibold transition ${
              modo === 'PEGAR' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            Probar / Pegar SMS
          </button>
          <button
            type="button"
            onClick={() => setModo('MACRODROID')}
            className={`py-2 rounded-lg text-xs font-semibold transition ${
              modo === 'MACRODROID' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            Recetas MacroDroid
          </button>
        </div>

        {modo === 'PEGAR' ? (
          <div className="space-y-3">
            <textarea
              rows={4}
              placeholder="Ej: Bancolombia le informa Compra por $45.900 en D1 TIENDAS con su tarjeta *7241..."
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-3 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 outline-none resize-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={procesando}
                onClick={() => analizar(false)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-semibold py-2.5 rounded-xl text-xs transition"
              >
                {procesando ? 'Analizando...' : 'Revisar y precargar'}
              </button>
              <button
                type="button"
                disabled={procesando}
                onClick={() => analizar(true)}
                className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
              >
                <Sparkles size={14} /> Auto-registrar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            {/* Receta 1: Bancos Push / SMS */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <Zap size={13} /> 1. Bancos Push / Gmail (Nu, Nequi, Bancolombia)
                </span>
                <button
                  type="button"
                  onClick={() => copiar('bancos', urlBancos, 'URL Bancos')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1 rounded-lg text-[10px] flex items-center gap-1"
                >
                  {copiadoId === 'bancos' ? <Check size={11} /> : <Copy size={11} />} URL
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Disparador: <b>Notificación recibida</b> (Nubank, Nequi, Bancolombia, Daviplata y Gmail filtrado por{' '}
                <code>Bancolombia</code>/<code>alertasynotificaciones</code>) → HTTP POST a{' '}
                <code className="text-emerald-300 break-all">{urlBancos}</code> con Tipo de contenido{' '}
                <code className="text-amber-300">text/plain</code> (evita errores por saltos de línea en Gmail):
              </p>
              <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2">
                <pre className="text-[10px] text-slate-300 flex-1 whitespace-pre-wrap font-mono">{bodyBancos}</pre>
                <button
                  type="button"
                  onClick={() => copiar('body-bancos', bodyBancos, 'Cuerpo Bancos')}
                  className="text-emerald-400 hover:text-emerald-300 p-1"
                >
                  {copiadoId === 'body-bancos' ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </div>

            {/* Receta 2: Gasto Rápido Efectivo */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold text-cyan-400 flex items-center gap-1.5">
                  <Smartphone size={13} /> 2. Gasto Rápido Efectivo (Quick Tile / Geofence)
                </span>
                <button
                  type="button"
                  onClick={() => copiar('rapido', `${baseLocal}/api/finanzas/macrodroid/gasto-rapido`, 'URL Gasto Rápido')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1 rounded-lg text-[10px] flex items-center gap-1"
                >
                  {copiadoId === 'rapido' ? <Check size={11} /> : <Copy size={11} />} URL
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Pide <code>monto</code> y <code>desc</code> con Diálogo de Entrada → HTTP POST a{' '}
                <code className="text-cyan-300">{baseLocal}/api/finanzas/macrodroid/gasto-rapido</code>
              </p>
              <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2">
                <code className="text-[10px] text-slate-300 flex-1 break-all">{bodyGastoRapido}</code>
                <button
                  type="button"
                  onClick={() => copiar('body-rapido', bodyGastoRapido, 'JSON Gasto Rápido')}
                  className="text-cyan-400 hover:text-cyan-300 p-1"
                >
                  {copiadoId === 'body-rapido' ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </div>

            {/* Receta 3: Resumen Diario */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="font-bold text-amber-400 flex items-center gap-1.5">
                  <Bell size={13} /> 3. Resumen Diario Nativo (7AM / 9PM)
                </span>
                <button
                  type="button"
                  onClick={() => copiar('resumen', `${baseLocal}/api/finanzas/macrodroid/resumen-diario`, 'URL Resumen')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1 rounded-lg text-[10px] flex items-center gap-1"
                >
                  {copiadoId === 'resumen' ? <Check size={11} /> : <Copy size={11} />} GET URL
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                HTTP GET a <code className="text-amber-300">{baseLocal}/api/finanzas/macrodroid/resumen-diario</code> y
                muestra el campo <code>texto_notificacion</code> en una notificación Android.
              </p>
            </div>

            {/* Receta 4: Backup Automático */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="font-bold text-indigo-400 flex items-center gap-1.5">
                  <HardDriveDownload size={13} /> 4. Backup Semanal a Download/
                </span>
                <button
                  type="button"
                  onClick={() => copiar('backup', `${baseLocal}/api/finanzas/backup/export`, 'URL Backup')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1 rounded-lg text-[10px] flex items-center gap-1"
                >
                  {copiadoId === 'backup' ? <Check size={11} /> : <Copy size={11} />} GET URL
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                HTTP GET a <code className="text-indigo-300">{baseLocal}/api/finanzas/backup/export</code> → Guardar
                respuesta en <code>/storage/emulated/0/Download/finanzas-backup.json</code>.
              </p>
            </div>

            {/* Config Local: Llaves Bre-B y Token opcional */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-2.5">
              <p className="font-bold text-slate-200 flex items-center gap-1.5">
                <KeyRound size={13} className="text-emerald-400" /> Ajustes de parser y seguridad local
              </p>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Tus llaves Bre-B propias (separadas por coma)</label>
                <input
                  value={llavesInput}
                  onChange={(e) => setLlavesInput(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(config.require_webhook_token)}
                  onChange={(e) => setConfig((prev) => ({ ...prev, require_webhook_token: e.target.checked }))}
                />
                Exigir header <code>X-Webhook-Token</code> en rutas MacroDroid
              </label>
              {config.require_webhook_token && (
                <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2">
                  <code className="text-[10px] text-emerald-300 flex-1 break-all">{config.webhook_token}</code>
                  <button
                    type="button"
                    onClick={() => copiar('tok', config.webhook_token, 'Token')}
                    className="text-emerald-400 p-1"
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={guardandoCfg}
                    onClick={() => guardarConfig({ regenerar_token: true })}
                    className="text-amber-400 p-1"
                    title="Regenerar token"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
              )}
              <button
                type="button"
                disabled={guardandoCfg}
                onClick={() => guardarConfig()}
                className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold py-2 rounded-xl text-xs transition"
              >
                {guardandoCfg ? 'Guardando...' : 'Guardar configuración'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { hoyBogotaISO } from '../utils/fechaBogota';
import DarkSelect from './ui/DarkSelect';
import { useFeedback } from './ui/feedbackStore';
import ImportarNotificacionModal from './finanzas/ImportarNotificacionModal';
import CompromisosSection from './finanzas/CompromisosSection';
import InversionesSection from './finanzas/InversionesSection';
import MicroAjusteModal from './finanzas/MicroAjusteModal';
import AbonoDeudaModal from './finanzas/AbonoDeudaModal';
import {
  ArrowUpCircle, ArrowDownCircle, ArrowLeftRight, Wallet, Plus, Trash2, Pencil,
  RefreshCw, X, CreditCard, Mail, ChevronLeft, ChevronRight, Banknote
} from 'lucide-react';

const MESES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const formatoCOP = (val) => {
  const num = Number(val) || 0;
  const tieneCentavos = Math.abs(num % 1) > 0.001;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: tieneCentavos ? 2 : 0,
    maximumFractionDigits: tieneCentavos ? 2 : 0,
  }).format(num);
};

const tipoCuentaDe = (c) => {
  if (c?.tipo_cuenta) return c.tipo_cuenta;
  const n = String(c?.nombre || '').toLowerCase();
  if (n.includes('efectivo')) return 'EFECTIVO';
  if (n.includes('cajita') || n.includes('abre camino') || n.includes('fondo') || n.includes('inversion') || n.includes('cdt')) {
    return 'INVERSION';
  }
  return 'DEBITO';
};

export default function FinanzasTab() {
  const { toast, confirmar } = useFeedback();
  const [anioInicial, mesInicial] = hoyBogotaISO().split('-').map(Number);

  // 3 vistas claras y unificadas (sin 5 saltos fragmentados)
  const [seccion, setSeccion] = useState('MOVIMIENTOS'); // 'MOVIMIENTOS' | 'CUENTAS' | 'COMPROMISOS'
  const [mesFiltro, setMesFiltro] = useState(mesInicial);
  const [anioFiltro, setAnioFiltro] = useState(anioInicial);

  const [resumen, setResumen] = useState({
    cuentas: [],
    categorias: [],
    ultimas_transacciones: [],
    balance_mensual: { ingresos: 0, gastos: 0, flujo_neto: 0 },
    consumo_categorias: [],
  });
  const [contratos, setContratos] = useState([]);
  const [deudas, setDeudas] = useState([]);
  const [gastosFijos, setGastosFijos] = useState([]);

  // Formulario de movimiento
  const [tipo, setTipo] = useState('GASTO');
  const [cuentaId, setCuentaId] = useState('');
  const [cuentaDestinoId, setCuentaDestinoId] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [editandoTx, setEditandoTx] = useState(null);
  const [procesando, setProcesando] = useState(false);

  // Modales
  const [modalImportar, setModalImportar] = useState(false);
  const [modalNuevaCat, setModalNuevaCat] = useState(false);
  const [nuevaCatNombre, setNuevaCatNombre] = useState('');
  const [nuevaCatTope, setNuevaCatTope] = useState('');

  // Cuentas y Tarjetas (EFECTIVO | DEBITO | CREDITO | INVERSION)
  const [cuentaExtractoId, setCuentaExtractoId] = useState(null);
  const [extractoData, setExtractoData] = useState(null);
  const [modalNuevaCuenta, setModalNuevaCuenta] = useState(false);
  const [nuevaCuentaNombre, setNuevaCuentaNombre] = useState('');
  const [nuevaCuentaTipo, setNuevaCuentaTipo] = useState('DEBITO');
  const [nuevaCuentaSaldo, setNuevaCuentaSaldo] = useState('');
  const [nuevaCuentaUltimos4, setNuevaCuentaUltimos4] = useState('');
  const [nuevaCuentaCupo, setNuevaCuentaCupo] = useState('');
  const [nuevaCuentaCorte, setNuevaCuentaCorte] = useState('');
  const [nuevaCuentaPagoLim, setNuevaCuentaPagoLim] = useState('');
  const [nuevaCuentaTasaEA, setNuevaCuentaTasaEA] = useState('');
  const [nuevaCuentaRetencion, setNuevaCuentaRetencion] = useState('');

  const [modalEditarCuenta, setModalEditarCuenta] = useState(null);
  const [editCuentaNombre, setEditCuentaNombre] = useState('');
  const [editCuentaTipo, setEditCuentaTipo] = useState('DEBITO');
  const [editCuentaUltimos4, setEditCuentaUltimos4] = useState('');
  const [editCuentaCupo, setEditCuentaCupo] = useState('');
  const [editCuentaCorte, setEditCuentaCorte] = useState('');
  const [editCuentaPagoLim, setEditCuentaPagoLim] = useState('');
  const [editCuentaTasaEA, setEditCuentaTasaEA] = useState('');
  const [editCuentaRetencion, setEditCuentaRetencion] = useState('');

  const [modalPagarCredito, setModalPagarCredito] = useState(null);
  const [pagoCreditoOrigenId, setPagoCreditoOrigenId] = useState('');
  const [pagoCreditoMonto, setPagoCreditoMonto] = useState('');

  const [cuentaMicroAjuste, setCuentaMicroAjuste] = useState(null);

  // Contratos
  const [modalContrato, setModalContrato] = useState(false);
  const [ctEmpresa, setCtEmpresa] = useState('');
  const [ctCargo, setCtCargo] = useState('');
  const [ctMonto, setCtMonto] = useState('');
  const [ctFrecuencia, setCtFrecuencia] = useState('MENSUAL');
  const [ctDia1, setCtDia1] = useState('30');
  const [ctDia2, setCtDia2] = useState('15');
  const [ctInicio, setCtInicio] = useState(() => hoyBogotaISO());
  const [ctDuracion, setCtDuracion] = useState('6');
  const [ctCuentaId, setCtCuentaId] = useState('');
  const [ctPrestaciones, setCtPrestaciones] = useState(false);
  const [ctCesantias, setCtCesantias] = useState('');
  const [modalCobrarCt, setModalCobrarCt] = useState(null);
  const [montoCobroCt, setMontoCobroCt] = useState('');

  // Deudas y Gastos Fijos
  const [modalDeuda, setModalDeuda] = useState(false);
  const [editandoDeuda, setEditandoDeuda] = useState(null);
  const [deudaTipo, setDeudaTipo] = useState('POR_COBRAR');
  const [deudaPersona, setDeudaPersona] = useState('');
  const [deudaConcepto, setDeudaConcepto] = useState('');
  const [deudaMonto, setDeudaMonto] = useState('');
  const [deudaFecha, setDeudaFecha] = useState('');
  const [deudaTasaInteres, setDeudaTasaInteres] = useState('');
  const [deudaCuotas, setDeudaCuotas] = useState('1');
  const [deudaNotas, setDeudaNotas] = useState('');
  const [modalAbonoDeuda, setModalAbonoDeuda] = useState(null);
  const [abonoMonto, setAbonoMonto] = useState('');

  const [modalGastoFijo, setModalGastoFijo] = useState(false);
  const [gfConcepto, setGfConcepto] = useState('');
  const [gfMonto, setGfMonto] = useState('');
  const [gfDia, setGfDia] = useState('5');
  const [gfCuentaId, setGfCuentaId] = useState('');
  const [gfCategoriaId, setGfCategoriaId] = useState('');

  const cargarTodo = useCallback(async () => {
    try {
      const [resData, ctData, dData, gfData] = await Promise.all([
        api.get(`/finanzas/resumen?mes=${mesFiltro}&anio=${anioFiltro}`),
        api.get('/finanzas/contratos'),
        api.get('/finanzas/deudas'),
        api.get('/finanzas/gastos-fijos'),
      ]);
      setResumen(resData);
      setContratos(ctData);
      setDeudas(dData);
      setGastosFijos(gfData);
    } catch (err) {
      toast(`Error cargando finanzas: ${err.message}`, 'error');
    }
  }, [mesFiltro, anioFiltro, toast]);

  useEffect(() => {
    let activo = true;
    Promise.all([
      api.get(`/finanzas/resumen?mes=${mesFiltro}&anio=${anioFiltro}`),
      api.get('/finanzas/contratos'),
      api.get('/finanzas/deudas'),
      api.get('/finanzas/gastos-fijos'),
    ])
      .then(([resData, ctData, dData, gfData]) => {
        if (!activo) return;
        setResumen(resData);
        setContratos(ctData);
        setDeudas(dData);
        setGastosFijos(gfData);
      })
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, [mesFiltro, anioFiltro]);

  const cuentasOperativas = resumen.cuentas.filter((c) => tipoCuentaDe(c) !== 'INVERSION');
  const cuentasInversion = resumen.cuentas.filter((c) => tipoCuentaDe(c) === 'INVERSION');

  // Valores efectivos derivados en render (elimina warnings de setState-in-effect)
  const cuentaActivaId = cuentaId || resumen.cuentas[0]?.id || '';
  const cuentaDestinoActivaId = cuentaDestinoId || resumen.cuentas[1]?.id || resumen.cuentas[0]?.id || '';
  const cuentaExtractoActivaId =
    cuentaExtractoId && cuentasOperativas.some((c) => Number(c.id) === Number(cuentaExtractoId))
      ? cuentaExtractoId
      : cuentasOperativas[0]?.id || null;
  const ctCuentaActivaId = ctCuentaId || resumen.cuentas[0]?.id || '';
  const gfCuentaActivaId = gfCuentaId || resumen.cuentas[0]?.id || '';

  const categoriasFiltradas = resumen.categorias.filter((c) => c.tipo === tipo);
  const categoriaActivaId =
    categoriasFiltradas.some((c) => String(c.id) === String(categoriaId))
      ? categoriaId
      : categoriasFiltradas[0]?.id || '';

  const cargarExtractoCuenta = useCallback(async (id) => {
    if (!id) return;
    setCuentaExtractoId(id);
    try {
      const data = await api.get(`/finanzas/cuentas/${id}/extracto`);
      setExtractoData(data);
    } catch (err) {
      toast(`Error al cargar extracto: ${err.message}`, 'error');
    }
  }, [toast]);

  useEffect(() => {
    if (seccion !== 'CUENTAS' || !cuentaExtractoActivaId) return;
    let activo = true;
    api
      .get(`/finanzas/cuentas/${cuentaExtractoActivaId}/extracto`)
      .then((data) => {
        if (activo) setExtractoData(data);
      })
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, [seccion, cuentaExtractoActivaId]);

  const cambiarMesFiltro = (delta) => {
    let m = mesFiltro + delta;
    let a = anioFiltro;
    if (m < 1) {
      m = 12;
      a -= 1;
    } else if (m > 12) {
      m = 1;
      a += 1;
    }
    setMesFiltro(m);
    setAnioFiltro(a);
  };

  const etiquetaCuenta = (c) => {
    const tc = tipoCuentaDe(c);
    if (tc === 'EFECTIVO') return c.nombre;
    const prefijo = tc === 'CREDITO' ? '[TC] ' : '';
    return c.ultimos_4 ? `${prefijo}${c.nombre} •••• ${c.ultimos_4}` : `${prefijo}${c.nombre}`;
  };

  // Handlers
  const guardarMovimiento = async (e) => {
    e.preventDefault();
    if (procesando) return;
    setProcesando(true);
    try {
      if (editandoTx) {
        await api.put(`/finanzas/transaccion/${editandoTx.id}`, {
          cuenta_id: Number(cuentaActivaId),
          categoria_id: Number(categoriaActivaId),
          monto: Number(monto),
          descripcion,
        });
        setEditandoTx(null);
        toast('Movimiento actualizado.', 'success');
      } else {
        await api.post('/finanzas/transaccion', {
          cuenta_id: Number(cuentaActivaId),
          cuenta_destino_id: tipo === 'TRANSFERENCIA' ? Number(cuentaDestinoActivaId) : null,
          categoria_id: tipo === 'TRANSFERENCIA' ? null : Number(categoriaActivaId),
          monto: Number(monto),
          tipo,
          descripcion,
        });
        toast('Movimiento registrado.', 'success');
      }
      setMonto('');
      setDescripcion('');
      await cargarTodo();
    } catch (err) {
      toast(`No se pudo guardar: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  const iniciarEdicionTx = (tx) => {
    if (tx.tipo === 'TRANSFERENCIA') return;
    setEditandoTx(tx);
    setTipo(tx.tipo);
    setCuentaId(tx.cuenta_id);
    setCategoriaId(tx.categoria_id);
    setMonto(String(tx.monto));
    setDescripcion(tx.descripcion || '');
  };

  const eliminarTx = async (id) => {
    if (procesando) return;
    const ok = await confirmar('Eliminar movimiento', 'Se revertirá automáticamente el saldo de la cuenta.');
    if (!ok) return;
    setProcesando(true);
    try {
      await api.delete(`/finanzas/transaccion/${id}`);
      await cargarTodo();
      if (seccion === 'CUENTAS' && cuentaExtractoActivaId) await cargarExtractoCuenta(cuentaExtractoActivaId);
      toast('Movimiento eliminado y saldo revertido.', 'info');
    } catch (err) {
      toast(`No se pudo eliminar: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  const crearCategoria = async (e) => {
    e.preventDefault();
    if (procesando) return;
    setProcesando(true);
    try {
      await api.post('/finanzas/categorias', {
        nombre: nuevaCatNombre,
        tipo: tipo === 'TRANSFERENCIA' ? 'GASTO' : tipo,
        presupuesto_mensual: Number(nuevaCatTope || 0),
      });
      setNuevaCatNombre('');
      setNuevaCatTope('');
      setModalNuevaCat(false);
      await cargarTodo();
      toast('Categoría creada.', 'success');
    } catch (err) {
      toast(`Error al crear categoría: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  const crearCuenta = async (e) => {
    e.preventDefault();
    if (procesando) return;
    setProcesando(true);
    try {
      const nueva = await api.post('/finanzas/cuentas', {
        nombre: nuevaCuentaNombre,
        tipo_cuenta: nuevaCuentaTipo,
        saldo_inicial: Number(nuevaCuentaSaldo || 0),
        ultimos_4:
          nuevaCuentaTipo === 'EFECTIVO' || nuevaCuentaTipo === 'INVERSION' ? null : nuevaCuentaUltimos4.trim() || null,
        cupo_total: nuevaCuentaTipo === 'CREDITO' ? Number(nuevaCuentaCupo || 0) : 0,
        dia_corte: nuevaCuentaTipo === 'CREDITO' && nuevaCuentaCorte ? Number(nuevaCuentaCorte) : null,
        dia_pago_limite: nuevaCuentaTipo === 'CREDITO' && nuevaCuentaPagoLim ? Number(nuevaCuentaPagoLim) : null,
        tasa_ea: nuevaCuentaTipo === 'INVERSION' ? Number(nuevaCuentaTasaEA || 0) : 0,
        retencion_pct: nuevaCuentaTipo === 'INVERSION' ? Number(nuevaCuentaRetencion || 0) : 0,
      });
      setNuevaCuentaNombre('');
      setNuevaCuentaTipo('DEBITO');
      setNuevaCuentaSaldo('');
      setNuevaCuentaUltimos4('');
      setNuevaCuentaCupo('');
      setNuevaCuentaCorte('');
      setNuevaCuentaPagoLim('');
      setNuevaCuentaTasaEA('');
      setNuevaCuentaRetencion('');
      setModalNuevaCuenta(false);
      await cargarTodo();
      if (nueva?.id) {
        setCuentaId(nueva.id);
        setCtCuentaId(nueva.id);
        setCuentaExtractoId(nueva.id);
      }
      toast('Cuenta/Fondo creado.', 'success');
    } catch (err) {
      toast(`Error al crear cuenta: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  const guardarEdicionCuenta = async (e) => {
    e.preventDefault();
    if (!modalEditarCuenta || procesando) return;
    setProcesando(true);
    try {
      await api.put(`/finanzas/cuentas/${modalEditarCuenta.id}`, {
        nombre: editCuentaNombre,
        tipo_cuenta: editCuentaTipo,
        ultimos_4:
          editCuentaTipo === 'EFECTIVO' || editCuentaTipo === 'INVERSION' ? null : editCuentaUltimos4.trim() || null,
        cupo_total: editCuentaTipo === 'CREDITO' ? Number(editCuentaCupo || 0) : 0,
        dia_corte: editCuentaTipo === 'CREDITO' && editCuentaCorte ? Number(editCuentaCorte) : null,
        dia_pago_limite: editCuentaTipo === 'CREDITO' && editCuentaPagoLim ? Number(editCuentaPagoLim) : null,
        tasa_ea: editCuentaTipo === 'INVERSION' ? Number(editCuentaTasaEA || 0) : 0,
        retencion_pct: editCuentaTipo === 'INVERSION' ? Number(editCuentaRetencion || 0) : 0,
      });
      setModalEditarCuenta(null);
      await cargarTodo();
      if (cuentaExtractoActivaId) await cargarExtractoCuenta(cuentaExtractoActivaId);
      toast('Cuenta/Fondo actualizado.', 'success');
    } catch (err) {
      toast(`Error al actualizar: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  const pagarTarjetaCredito = async (e) => {
    e.preventDefault();
    if (!modalPagarCredito || procesando) return;
    setProcesando(true);
    try {
      await api.post('/finanzas/transaccion', {
        cuenta_id: Number(pagoCreditoOrigenId),
        cuenta_destino_id: Number(modalPagarCredito.id),
        categoria_id: null,
        monto: Number(pagoCreditoMonto),
        tipo: 'TRANSFERENCIA',
        descripcion: `Pago tarjeta de crédito ${modalPagarCredito.nombre}`,
      });
      setModalPagarCredito(null);
      setPagoCreditoMonto('');
      await cargarTodo();
      if (cuentaExtractoActivaId) await cargarExtractoCuenta(cuentaExtractoActivaId);
      toast('Pago a tarjeta de crédito registrado.', 'success');
    } catch (err) {
      toast(`Error al pagar tarjeta: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  const crearContrato = async (e) => {
    e.preventDefault();
    if (procesando) return;
    setProcesando(true);
    try {
      await api.post('/finanzas/contratos', {
        empresa: ctEmpresa,
        cargo: ctCargo,
        monto_mensual: Number(ctMonto),
        frecuencia_pago: ctFrecuencia,
        dia_pago_1: Number(ctDia1),
        dia_pago_2: Number(ctDia2),
        fecha_inicio: ctInicio,
        duracion_meses: Number(ctDuracion),
        cuenta_destino_id: Number(ctCuentaActivaId),
        incluye_prestaciones: ctPrestaciones,
        valor_cesantias_estimado: Number(ctCesantias || 0),
      });
      setCtEmpresa('');
      setCtCargo('');
      setCtMonto('');
      setCtCesantias('');
      setModalContrato(false);
      await cargarTodo();
      toast('Contrato guardado y proyectado en calendario.', 'success');
    } catch (err) {
      toast(`Error al crear contrato: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  const confirmarCobroContrato = async (e) => {
    e.preventDefault();
    if (procesando) return;
    setProcesando(true);
    try {
      await api.post(`/finanzas/contratos/${modalCobrarCt.id}/cobrar`, { monto_recibido: Number(montoCobroCt) });
      setModalCobrarCt(null);
      setMontoCobroCt('');
      await cargarTodo();
      toast('Pago recibido y acreditado en cuenta.', 'success');
    } catch (err) {
      toast(`Error al registrar cobro: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  const crearDeuda = async (e) => {
    e.preventDefault();
    if (procesando) return;
    setProcesando(true);
    try {
      const payload = {
        tipo: deudaTipo,
        persona_entidad: deudaPersona,
        concepto: deudaConcepto,
        monto_total: Number(deudaMonto),
        fecha_limite: deudaFecha || null,
        tasa_interes_mensual: Number(deudaTasaInteres || 0),
        numero_cuotas: Math.max(1, Number(deudaCuotas || 1)),
        notas: deudaNotas || '',
      };
      if (editandoDeuda) {
        await api.put(`/finanzas/deudas/${editandoDeuda.id}`, payload);
      } else {
        await api.post('/finanzas/deudas', payload);
      }
      setEditandoDeuda(null);
      setDeudaPersona('');
      setDeudaConcepto('');
      setDeudaMonto('');
      setDeudaFecha('');
      setDeudaTasaInteres('');
      setDeudaCuotas('1');
      setDeudaNotas('');
      setModalDeuda(false);
      await cargarTodo();
      toast(editandoDeuda ? 'Deuda/préstamo actualizado.' : 'Registro de deuda/préstamo guardado.', 'success');
    } catch (err) {
      toast(`Error al guardar deuda: ${err.message}`, 'error');
    } finally {
      setProcesando(false);
    }
  };

  // Liquidez Disponible = solo EFECTIVO + DEBITO (excluye CREDITO e INVERSION)
  const cuentasLiquidas = resumen.cuentas.filter((c) => {
    const tc = tipoCuentaDe(c);
    return tc === 'EFECTIVO' || tc === 'DEBITO';
  });
  const cuentasCredito = resumen.cuentas.filter((c) => tipoCuentaDe(c) === 'CREDITO');
  const saldoTotalLiquido = cuentasLiquidas.reduce((acc, c) => acc + Number(c.saldo_actual || 0), 0);
  const deudaTotalCredito = cuentasCredito.reduce((acc, c) => acc + Math.max(0, Number(c.saldo_actual || 0)), 0);

  return (
    <div className="space-y-4 pb-24">
      {/* Cabecera de Liquidez Total + Ingresos/Gastos del Mes (sin Flujo ni Inversiones) */}
      <div className="bg-gradient-to-br from-slate-900 to-emerald-950/40 p-4 rounded-3xl border border-emerald-500/20 space-y-3">
        <div className="flex justify-between items-start gap-2">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-slate-400">Liquidez Total Disponible</span>
            <p className="text-2xl font-extrabold text-white">{formatoCOP(saldoTotalLiquido)}</p>
            {deudaTotalCredito > 0 && (
              <span className="inline-block mt-1 text-[10px] font-bold text-purple-300 bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 rounded-full">
                Deuda Crédito: {formatoCOP(deudaTotalCredito)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 bg-black/30 border border-white/10 rounded-xl px-1.5 py-1 text-[11px] font-bold text-slate-200 shrink-0">
            <button type="button" onClick={() => cambiarMesFiltro(-1)} className="p-0.5 hover:text-white">
              <ChevronLeft size={14} />
            </button>
            <span className="px-1">{MESES_CORTO[mesFiltro - 1]} {anioFiltro}</span>
            <button type="button" onClick={() => cambiarMesFiltro(1)} className="p-0.5 hover:text-white">
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
          <div className="bg-black/25 p-2.5 rounded-xl">
            <span className="text-slate-400 text-[10px] block">Ingresos ({MESES_CORTO[mesFiltro - 1]})</span>
            <span className="text-sm font-extrabold text-emerald-400 semantic-income">
              +{formatoCOP(resumen.balance_mensual.ingresos)}
            </span>
          </div>
          <div className="bg-black/25 p-2.5 rounded-xl">
            <span className="text-slate-400 text-[10px] block">Gastos ({MESES_CORTO[mesFiltro - 1]})</span>
            <span className="text-sm font-extrabold text-rose-400">
              -{formatoCOP(resumen.balance_mensual.gastos)}
            </span>
          </div>
        </div>
      </div>

      {/* Navegación en 4 vistas separando Inversiones de Tarjetas/Cuentas */}
      <div className="grid grid-cols-4 gap-1 bg-slate-900 p-1 rounded-2xl border border-slate-800 text-[11px] font-bold">
        {[
          { id: 'MOVIMIENTOS', label: 'Movimientos' },
          { id: 'CUENTAS', label: 'Cuentas' },
          { id: 'INVERSIONES', label: 'Inversiones' },
          { id: 'COMPROMISOS', label: 'Compromisos' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSeccion(t.id)}
            className={`py-2 rounded-xl transition ${
              seccion === t.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* VISTA 1: MOVIMIENTOS */}
      {seccion === 'MOVIMIENTOS' && (
        <div className="space-y-4">
          <form onSubmit={guardarMovimiento} className="bg-slate-900 p-4 rounded-3xl border border-slate-800 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-[11px] font-bold uppercase text-slate-400">
                {editandoTx ? 'Editando Movimiento' : 'Registro Rápido'}
              </span>
              <button
                type="button"
                onClick={() => setModalImportar(true)}
                className="text-[11px] font-bold text-sky-300 bg-sky-500/15 border border-sky-500/30 px-2.5 py-1 rounded-xl flex items-center gap-1"
              >
                <Mail size={12} /> MacroDroid / Bancos
              </button>
            </div>

            {editandoTx && (
              <div className="flex justify-between items-center bg-amber-500/15 border border-amber-500/30 px-3 py-1.5 rounded-xl text-xs text-amber-300">
                <span>Editando movimiento #{editandoTx.id}</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditandoTx(null);
                    setMonto('');
                    setDescripcion('');
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1.5 bg-slate-800 p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                disabled={Boolean(editandoTx)}
                onClick={() => setTipo('GASTO')}
                className={`py-2 rounded-lg flex items-center justify-center gap-1 disabled:opacity-50 ${
                  tipo === 'GASTO' ? 'bg-rose-500 text-white' : 'text-slate-400'
                }`}
              >
                <ArrowDownCircle size={14} /> Gasto
              </button>
              <button
                type="button"
                disabled={Boolean(editandoTx)}
                onClick={() => setTipo('INGRESO')}
                className={`py-2 rounded-lg flex items-center justify-center gap-1 disabled:opacity-50 ${
                  tipo === 'INGRESO' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                <ArrowUpCircle size={14} /> Ingreso
              </button>
              <button
                type="button"
                disabled={Boolean(editandoTx)}
                onClick={() => setTipo('TRANSFERENCIA')}
                className={`py-2 rounded-lg flex items-center justify-center gap-1 disabled:opacity-50 ${
                  tipo === 'TRANSFERENCIA' ? 'bg-sky-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                <ArrowLeftRight size={14} /> Pasar
              </button>
            </div>

            {tipo === 'TRANSFERENCIA' ? (
              <div className="grid grid-cols-2 gap-2">
                <DarkSelect
                  label="Desde (Sale)"
                  value={cuentaActivaId}
                  onChange={setCuentaId}
                  options={resumen.cuentas.map((c) => ({ value: c.id, label: etiquetaCuenta(c), sub: formatoCOP(c.saldo_actual) }))}
                />
                <DarkSelect
                  label="Hacia (Entra)"
                  value={cuentaDestinoActivaId}
                  onChange={setCuentaDestinoId}
                  options={resumen.cuentas.map((c) => ({ value: c.id, label: etiquetaCuenta(c), sub: formatoCOP(c.saldo_actual) }))}
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <DarkSelect
                  label="Cuenta / Tarjeta"
                  value={cuentaActivaId}
                  onChange={setCuentaId}
                  options={resumen.cuentas.map((c) => ({ value: c.id, label: etiquetaCuenta(c), sub: formatoCOP(c.saldo_actual) }))}
                />
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[11px] text-slate-400">Categoría</span>
                    <button
                      type="button"
                      onClick={() => setModalNuevaCat(true)}
                      className="text-[10px] text-emerald-400 font-bold flex items-center gap-0.5"
                    >
                      <Plus size={11} /> Nueva
                    </button>
                  </div>
                  <DarkSelect
                    value={categoriaActivaId}
                    onChange={setCategoriaId}
                    options={categoriasFiltradas.map((cat) => ({ value: cat.id, label: cat.nombre }))}
                  />
                </div>
              </div>
            )}

            <input
              type="number"
              placeholder="Monto (ej: 100000)"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white"
            />

            <input
              type="text"
              placeholder={tipo === 'TRANSFERENCIA' ? 'Nota de transferencia...' : 'Detalle (ej: Almuerzo, Arriendo...)'}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white"
            />

            <button
              type="submit"
              disabled={procesando}
              className={`w-full font-bold py-3 rounded-xl text-xs disabled:opacity-60 ${
                tipo === 'INGRESO'
                  ? 'bg-emerald-500 text-slate-950'
                  : tipo === 'TRANSFERENCIA'
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-rose-500 text-white'
              }`}
            >
              {procesando
                ? 'Procesando...'
                : editandoTx
                ? 'Actualizar Movimiento'
                : tipo === 'TRANSFERENCIA'
                ? 'Transferir entre Cuentas'
                : `Registrar ${tipo === 'INGRESO' ? 'Ingreso' : 'Gasto'}`}
            </button>
          </form>

          {resumen.consumo_categorias.some((c) => Number(c.presupuesto_mensual) > 0) && (
            <div className="bg-slate-900 p-4 rounded-3xl border border-slate-800 space-y-2.5">
              <h3 className="text-xs font-bold text-slate-300 uppercase">Topes de Gasto ({MESES_CORTO[mesFiltro - 1]})</h3>
              {resumen.consumo_categorias
                .filter((c) => Number(c.presupuesto_mensual) > 0)
                .map((cat) => {
                  const pct = Math.min(100, Math.round((Number(cat.gastado_mes) / Number(cat.presupuesto_mensual)) * 100));
                  return (
                    <div key={cat.id} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-200">{cat.nombre}</span>
                        <span className="text-slate-400">
                          {formatoCOP(cat.gastado_mes)} / {formatoCOP(cat.presupuesto_mensual)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pct >= 90 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-400 uppercase">Historial Reciente</h3>
            {resumen.ultimas_transacciones.map((tx) => (
              <div key={tx.id} className="bg-slate-900 p-3 rounded-2xl border border-slate-800 flex justify-between items-center gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {tx.tipo === 'TRANSFERENCIA'
                      ? `${tx.cuenta_nombre} → ${tx.cuenta_destino_nombre}`
                      : `${tx.categoria_nombre} (${tx.cuenta_nombre})`}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {tx.descripcion || 'Sin detalle'} • {new Date(tx.fecha_hora).toLocaleDateString('es-CO')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-xs font-extrabold ${
                      tx.tipo === 'INGRESO'
                        ? 'text-emerald-400 semantic-income'
                        : tx.tipo === 'TRANSFERENCIA'
                        ? 'text-sky-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {tx.tipo === 'INGRESO' ? '+' : tx.tipo === 'TRANSFERENCIA' ? '⇄ ' : '-'}
                    {formatoCOP(tx.monto)}
                  </span>
                  {tx.tipo !== 'TRANSFERENCIA' && (
                    <button onClick={() => iniciarEdicionTx(tx)} className="text-slate-400 hover:text-amber-300 p-1">
                      <Pencil size={13} />
                    </button>
                  )}
                  <button onClick={() => eliminarTx(tx.id)} className="text-slate-400 hover:text-rose-400 p-1">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VISTA 2: TARJETAS Y CUENTAS */}
      {seccion === 'CUENTAS' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase text-slate-400">Mis Cuentas y Tarjetas</h3>
            <button
              onClick={() => setModalNuevaCuenta(true)}
              className="text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-xl font-bold flex items-center gap-1"
            >
              <Plus size={13} /> Cuenta / Tarjeta
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {cuentasOperativas.map((c) => {
              const activa = Number(cuentaExtractoActivaId) === Number(c.id);
              const tc = tipoCuentaDe(c);
              const esCredito = tc === 'CREDITO';
              const esEfectivo = tc === 'EFECTIVO';
              const cupoDisp = esCredito ? Math.max(0, Number(c.cupo_total || 0) - Number(c.saldo_actual || 0)) : 0;

              return (
                <button
                  key={c.id}
                  onClick={() => cargarExtractoCuenta(c.id)}
                  className={`p-3 rounded-2xl border text-left transition space-y-1 ${
                    activa
                      ? esCredito
                        ? 'bg-purple-500/15 border-purple-400'
                        : esEfectivo
                        ? 'bg-amber-500/15 border-amber-400'
                        : 'bg-cyan-500/15 border-cyan-400'
                      : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] text-slate-200 font-bold flex items-center gap-1 truncate">
                      {esEfectivo ? (
                        <Banknote size={12} className="text-amber-400 shrink-0" />
                      ) : esCredito ? (
                        <CreditCard size={12} className="text-purple-400 shrink-0" />
                      ) : (
                        <Wallet size={12} className="text-cyan-400 shrink-0" />
                      )}
                      <span className="truncate">{c.nombre}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                        esCredito
                          ? 'bg-purple-500/20 text-purple-300'
                          : esEfectivo
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-cyan-500/15 text-cyan-300'
                      }`}
                    >
                      {esCredito ? 'Crédito' : esEfectivo ? 'Efectivo' : 'Débito'}
                    </span>
                    {!esEfectivo && c.ultimos_4 && (
                      <span className="text-[9px] font-mono text-slate-400">•••• {c.ultimos_4}</span>
                    )}
                  </div>

                  <p className={`text-xs font-extrabold truncate pt-0.5 ${esCredito ? 'text-purple-200' : 'text-white'}`}>
                    {esCredito ? `Deuda: ${formatoCOP(c.saldo_actual)}` : formatoCOP(c.saldo_actual)}
                  </p>
                  {esCredito && Number(c.cupo_total) > 0 && (
                    <p className="text-[9px] text-slate-400 truncate">Disp: {formatoCOP(cupoDisp)}</p>
                  )}
                </button>
              );
            })}
          </div>

          {extractoData && extractoData.cuenta && (() => {
            const ctActual = extractoData.cuenta;
            const tcActual = tipoCuentaDe(ctActual);
            const esCredito = tcActual === 'CREDITO';
            const esEfectivo = tcActual === 'EFECTIVO';
            const esInversion = tcActual === 'INVERSION';
            const cupoTotal = Number(ctActual.cupo_total || 0);
            const deudaActual = Math.max(0, Number(ctActual.saldo_actual || 0));
            const cupoDisponible = Math.max(0, cupoTotal - deudaActual);
            const pctCupo = cupoTotal > 0 ? Math.min(100, Math.round((deudaActual / cupoTotal) * 100)) : 0;

            return (
              <div className="bg-slate-900 p-4 rounded-3xl border border-slate-800 space-y-3">
                <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                  <div>
                    <span
                      className={`text-[10px] uppercase font-bold ${
                        esCredito
                          ? 'text-purple-400'
                          : esInversion
                          ? 'text-indigo-400'
                          : esEfectivo
                          ? 'text-amber-400'
                          : 'text-cyan-400'
                      }`}
                    >
                      {esCredito
                        ? `Tarjeta de Crédito${ctActual.ultimos_4 ? ` •••• ${ctActual.ultimos_4}` : ''}`
                        : esInversion
                        ? `Inversión / Fondo (No líquido)${Number(ctActual.tasa_ea) > 0 ? ` • ${ctActual.tasa_ea}% EA` : ''}`
                        : esEfectivo
                        ? 'Efectivo'
                        : `Débito / Billetera${ctActual.ultimos_4 ? ` •••• ${ctActual.ultimos_4}` : ''}`}
                    </span>
                    <h4 className="text-lg font-extrabold text-white">{ctActual.nombre}</h4>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        setModalEditarCuenta(ctActual);
                        setEditCuentaNombre(ctActual.nombre);
                        setEditCuentaTipo(tcActual);
                        setEditCuentaUltimos4(ctActual.ultimos_4 || '');
                        setEditCuentaCupo(ctActual.cupo_total ? String(ctActual.cupo_total) : '');
                        setEditCuentaCorte(ctActual.dia_corte ? String(ctActual.dia_corte) : '');
                        setEditCuentaPagoLim(ctActual.dia_pago_limite ? String(ctActual.dia_pago_limite) : '');
                        setEditCuentaTasaEA(ctActual.tasa_ea ? String(ctActual.tasa_ea) : '');
                        setEditCuentaRetencion(ctActual.retencion_pct ? String(ctActual.retencion_pct) : '');
                      }}
                      className="bg-slate-800 hover:bg-slate-700 text-slate-300 p-2 rounded-xl border border-slate-700"
                      title="Editar cuenta o tarjeta"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={() => setCuentaMicroAjuste(ctActual)}
                      className="bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 px-3 py-1.5 rounded-xl flex items-center gap-1.5 border border-slate-700"
                    >
                      <RefreshCw size={12} className="text-amber-400" /> Micro-ajuste
                    </button>
                    <button
                      onClick={async () => {
                        const ok = await confirmar('Eliminar cuenta', 'Solo se puede borrar si no tiene movimientos asociados.');
                        if (!ok) return;
                        try {
                          await api.delete(`/finanzas/cuentas/${ctActual.id}`);
                          setExtractoData(null);
                          setCuentaExtractoId(null);
                          await cargarTodo();
                          toast('Cuenta eliminada.', 'info');
                        } catch (err) {
                          toast(err.message || 'Elimina primero los movimientos de esta cuenta.', 'error');
                        }
                      }}
                      className="bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 p-2 rounded-xl border border-slate-700"
                      title="Eliminar cuenta"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Panel exclusivo de Tarjeta de Crédito: cupo, corte, fecha límite y botón Pagar */}
                {esCredito && (
                  <div className="bg-purple-950/30 border border-purple-500/30 rounded-2xl p-3 space-y-2.5">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-purple-300 block">Deuda Usada</span>
                        <span className="font-extrabold text-white">{formatoCOP(deudaActual)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-purple-300 block">Cupo Libre</span>
                        <span className="font-extrabold text-emerald-400 semantic-income">{formatoCOP(cupoDisponible)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-purple-300 block">Cupo Total</span>
                        <span className="font-bold text-slate-300">{formatoCOP(cupoTotal)}</span>
                      </div>
                    </div>
                    {cupoTotal > 0 && (
                      <div className="space-y-1">
                        <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pctCupo >= 80 ? 'bg-rose-500' : 'bg-purple-400'}`}
                            style={{ width: `${pctCupo}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span>Uso del cupo: {pctCupo}%</span>
                          <span>
                            {ctActual.dia_corte ? `Corte: día ${ctActual.dia_corte}` : ''}
                            {ctActual.dia_corte && ctActual.dia_pago_limite ? ' • ' : ''}
                            {ctActual.dia_pago_limite ? `Pago límite: día ${ctActual.dia_pago_limite}` : ''}
                          </span>
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setModalPagarCredito(ctActual);
                        setPagoCreditoOrigenId(cuentasLiquidas[0]?.id || '');
                        setPagoCreditoMonto(String(deudaActual > 0 ? deudaActual : ''));
                      }}
                      className="w-full bg-purple-500 hover:bg-purple-400 text-slate-950 font-extrabold py-2 rounded-xl text-xs"
                    >
                      Pagar Tarjeta de Crédito
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-xl">
                    <span className="text-[10px] text-emerald-300 semantic-income block">
                      {esCredito ? 'Pagos / Abonos' : 'Total Entradas'}
                    </span>
                    <span className="font-extrabold text-emerald-400 semantic-income">+{formatoCOP(extractoData.total_entradas)}</span>
                  </div>
                  <div className="bg-rose-500/10 border border-rose-500/20 p-2.5 rounded-xl">
                    <span className="text-[10px] text-rose-300 block">
                      {esCredito ? 'Compras / Cargos' : 'Total Salidas'}
                    </span>
                    <span className="font-extrabold text-rose-400">-{formatoCOP(extractoData.total_salidas)}</span>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  {extractoData.movimientos.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">Sin movimientos en esta cuenta.</p>
                  ) : (
                    extractoData.movimientos.map((m) => (
                      <div key={m.id} className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 flex justify-between items-center gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{m.etiqueta}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {m.descripcion || 'Sin nota'} • {new Date(m.fecha_hora).toLocaleDateString('es-CO')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-xs font-extrabold ${m.sentido === 'ENTRADA' ? 'text-emerald-400 semantic-income' : 'text-rose-400'}`}>
                            {m.sentido === 'ENTRADA' ? '+' : '-'}
                            {formatoCOP(m.monto)}
                          </span>
                          <button onClick={() => eliminarTx(m.id)} className="text-slate-500 hover:text-rose-400 p-1">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* VISTA 2B: INVERSIONES / CAJITAS (SEPARADA DE CUENTAS OPERATIVAS) */}
      {seccion === 'INVERSIONES' && (
        <InversionesSection
          cuentasInversion={cuentasInversion}
          formatoCOP={formatoCOP}
          onNuevaInversion={() => {
            setNuevaCuentaTipo('INVERSION');
            setModalNuevaCuenta(true);
          }}
          onEditarInversion={(c) => {
            setModalEditarCuenta(c);
            setEditCuentaNombre(c.nombre);
            setEditCuentaTipo('INVERSION');
            setEditCuentaUltimos4('');
            setEditCuentaCupo('');
            setEditCuentaCorte('');
            setEditCuentaPagoLim('');
            setEditCuentaTasaEA(c.tasa_ea ? String(c.tasa_ea) : '');
            setEditCuentaRetencion(c.retencion_pct ? String(c.retencion_pct) : '');
          }}
          onMicroAjuste={(c) => setCuentaMicroAjuste(c)}
        />
      )}

      {/* VISTA 3: COMPROMISOS UNIFICADOS (FIJOS + CONTRATOS + DEUDAS) */}
      {seccion === 'COMPROMISOS' && (
        <CompromisosSection
          contratos={contratos}
          gastosFijos={gastosFijos}
          deudas={deudas}
          procesando={procesando}
          formatoCOP={formatoCOP}
          onAbrirNuevoFijo={() => setModalGastoFijo(true)}
          onPagarFijo={async (gf) => {
            if (procesando) return;
            setProcesando(true);
            try {
              await api.post(`/finanzas/gastos-fijos/${gf.id}/pagar`, {
                monto_pagado: gf.monto_mensual,
                cuenta_id: gf.cuenta_id,
              });
              await cargarTodo();
              toast(`Pago mensual de ${gf.concepto} registrado.`, 'success');
            } catch (err) {
              toast(`Error al pagar gasto fijo: ${err.message}`, 'error');
            } finally {
              setProcesando(false);
            }
          }}
          onEliminarFijo={async (id) => {
            const ok = await confirmar('Eliminar gasto fijo', '¿Deseas quitar este gasto fijo mensual?');
            if (!ok) return;
            try {
              await api.delete(`/finanzas/gastos-fijos/${id}`);
              await cargarTodo();
              toast('Gasto fijo eliminado.', 'info');
            } catch (err) {
              toast(err.message, 'error');
            }
          }}
          onAbrirNuevoContrato={() => setModalContrato(true)}
          onAbrirCobrarContrato={(ct, cuota) => {
            setModalCobrarCt(ct);
            setMontoCobroCt(String(cuota));
          }}
          onEliminarContrato={async (id) => {
            const ok = await confirmar('Eliminar contrato', '¿Deseas eliminar este contrato?');
            if (!ok) return;
            try {
              await api.delete(`/finanzas/contratos/${id}`);
              await cargarTodo();
              toast('Contrato eliminado.', 'info');
            } catch (err) {
              toast(err.message, 'error');
            }
          }}
          onAbrirNuevaDeuda={() => {
            setEditandoDeuda(null);
            setDeudaTipo('POR_PAGAR');
            setDeudaPersona('');
            setDeudaConcepto('');
            setDeudaMonto('');
            setDeudaFecha('');
            setDeudaTasaInteres('');
            setDeudaCuotas('1');
            setDeudaNotas('');
            setModalDeuda(true);
          }}
          onAbrirEditarDeuda={(d) => {
            setEditandoDeuda(d);
            setDeudaTipo(d.tipo || 'POR_PAGAR');
            setDeudaPersona(d.persona_entidad || '');
            setDeudaConcepto(d.concepto || '');
            setDeudaMonto(String(d.monto_total || ''));
            setDeudaFecha(d.fecha_limite ? String(d.fecha_limite).slice(0, 10) : '');
            setDeudaTasaInteres(d.tasa_interes_mensual ? String(d.tasa_interes_mensual) : '');
            setDeudaCuotas(String(d.numero_cuotas || 1));
            setDeudaNotas(d.notas || '');
            setModalDeuda(true);
          }}
          onAbrirAbonarDeuda={(d, montoFijo) => {
            setModalAbonoDeuda(d);
            setAbonoMonto(montoFijo ? String(montoFijo) : String(d.monto_pendiente));
          }}
          onEliminarDeuda={async (id) => {
            const ok = await confirmar('Eliminar registro', '¿Deseas eliminar esta deuda/préstamo?');
            if (!ok) return;
            try {
              await api.delete(`/finanzas/deudas/${id}`);
              await cargarTodo();
              toast('Registro eliminado.', 'info');
            } catch (err) {
              toast(err.message, 'error');
            }
          }}
        />
      )}

      {/* ================= MODALES ================= */}
      {modalImportar && (
        <ImportarNotificacionModal
          onCerrar={() => setModalImportar(false)}
          onAutoRegistrado={cargarTodo}
          onDetectado={(res) => {
            setEditandoTx(null);
            setTipo(res.tipo);
            setMonto(String(res.monto));
            setDescripcion(res.descripcion || '');
            if (res.cuenta_sugerida_id) setCuentaId(res.cuenta_sugerida_id);
            if (res.cuenta_destino_sugerida_id) setCuentaDestinoId(res.cuenta_destino_sugerida_id);
            if (res.categoria_sugerida_id) setCategoriaId(res.categoria_sugerida_id);
          }}
        />
      )}

      {modalNuevaCat && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form onSubmit={crearCategoria} className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-white">Nueva Categoría ({tipo})</h3>
              <button type="button" onClick={() => setModalNuevaCat(false)}><X size={16} /></button>
            </div>
            <input
              type="text"
              placeholder="Nombre (ej: Ropa, Arriendo, Barbería)"
              value={nuevaCatNombre}
              onChange={(e) => setNuevaCatNombre(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            {tipo === 'GASTO' && (
              <input
                type="number"
                placeholder="Tope mensual opcional (ej: 300000)"
                value={nuevaCatTope}
                onChange={(e) => setNuevaCatTope(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            )}
            <button type="submit" disabled={procesando} className="w-full bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-xl text-xs">
              Crear Categoría
            </button>
          </form>
        </div>
      )}

      {modalNuevaCuenta && (
        <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-4">
          <form onSubmit={crearCuenta} className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-white">Nueva Cuenta / Tarjeta</h3>
              <button type="button" onClick={() => setModalNuevaCuenta(false)}><X size={16} /></button>
            </div>

            <div className="grid grid-cols-4 gap-1 bg-slate-800 p-1 rounded-xl text-[10px] font-bold">
              {[
                { id: 'EFECTIVO', label: 'Efectivo' },
                { id: 'DEBITO', label: 'Débito' },
                { id: 'INVERSION', label: 'Inversión' },
                { id: 'CREDITO', label: 'Crédito' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setNuevaCuentaTipo(t.id)}
                  className={`py-1.5 rounded-lg ${
                    nuevaCuentaTipo === t.id
                      ? t.id === 'CREDITO'
                        ? 'bg-purple-500 text-slate-950'
                        : t.id === 'INVERSION'
                        ? 'bg-indigo-500 text-white'
                        : 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              placeholder={
                nuevaCuentaTipo === 'EFECTIVO'
                  ? 'Nombre (ej: Billetera Efectivo)'
                  : nuevaCuentaTipo === 'INVERSION'
                  ? 'Nombre (ej: Cajita Nu, Respaldo Abre Caminos)'
                  : nuevaCuentaTipo === 'CREDITO'
                  ? 'Nombre (ej: Nu Crédito, Visa Bancolombia)'
                  : 'Nombre (ej: Bancolombia Débito, Nequi)'
              }
              value={nuevaCuentaNombre}
              onChange={(e) => setNuevaCuentaNombre(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />

            <div className={nuevaCuentaTipo === 'EFECTIVO' ? '' : 'grid grid-cols-2 gap-2'}>
              <input
                type="number"
                placeholder={nuevaCuentaTipo === 'CREDITO' ? 'Deuda actual (0 si nueva)' : 'Saldo actual'}
                value={nuevaCuentaSaldo}
                onChange={(e) => setNuevaCuentaSaldo(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
              {nuevaCuentaTipo === 'INVERSION' && (
                <div className="grid grid-cols-2 gap-2 col-span-2">
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="100"
                    placeholder="Tasa % EA (ej: 9.25)"
                    value={nuevaCuentaTasaEA}
                    onChange={(e) => setNuevaCuentaTasaEA(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    placeholder="Retención % (ej: 7)"
                    value={nuevaCuentaRetencion}
                    onChange={(e) => setNuevaCuentaRetencion(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              )}
              {nuevaCuentaTipo !== 'EFECTIVO' && nuevaCuentaTipo !== 'INVERSION' && (
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="Últimos 4 dígitos"
                  value={nuevaCuentaUltimos4}
                  onChange={(e) => setNuevaCuentaUltimos4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
                />
              )}
            </div>

            {nuevaCuentaTipo === 'CREDITO' && (
              <div className="space-y-2 pt-1 border-t border-slate-800">
                <input
                  type="number"
                  placeholder="Cupo total aprobado (ej: 3000000)"
                  value={nuevaCuentaCupo}
                  onChange={(e) => setNuevaCuentaCupo(e.target.value)}
                  required
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    max="31"
                    placeholder="Día corte (ej: 15)"
                    value={nuevaCuentaCorte}
                    onChange={(e) => setNuevaCuentaCorte(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    min="1"
                    max="31"
                    placeholder="Día límite pago (ej: 2)"
                    value={nuevaCuentaPagoLim}
                    onChange={(e) => setNuevaCuentaPagoLim(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            )}

            <button type="submit" disabled={procesando} className="w-full bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-xl text-xs">
              Guardar Cuenta / Tarjeta
            </button>
          </form>
        </div>
      )}

      {modalEditarCuenta && (
        <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-4">
          <form onSubmit={guardarEdicionCuenta} className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-white">Editar Cuenta / Tarjeta</h3>
              <button type="button" onClick={() => setModalEditarCuenta(null)}><X size={16} /></button>
            </div>

            <div className="grid grid-cols-4 gap-1 bg-slate-800 p-1 rounded-xl text-[10px] font-bold">
              {[
                { id: 'EFECTIVO', label: 'Efectivo' },
                { id: 'DEBITO', label: 'Débito' },
                { id: 'INVERSION', label: 'Inversión' },
                { id: 'CREDITO', label: 'Crédito' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEditCuentaTipo(t.id)}
                  className={`py-1.5 rounded-lg ${
                    editCuentaTipo === t.id
                      ? t.id === 'CREDITO'
                        ? 'bg-purple-500 text-slate-950'
                        : t.id === 'INVERSION'
                        ? 'bg-indigo-500 text-white'
                        : 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={editCuentaNombre}
              onChange={(e) => setEditCuentaNombre(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />

            {editCuentaTipo === 'INVERSION' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Rentabilidad % EA</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="100"
                    placeholder="Ej: 9.25"
                    value={editCuentaTasaEA}
                    onChange={(e) => setEditCuentaTasaEA(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Retención % (opc.)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    placeholder="Ej: 7"
                    value={editCuentaRetencion}
                    onChange={(e) => setEditCuentaRetencion(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            )}

            {editCuentaTipo !== 'EFECTIVO' && editCuentaTipo !== 'INVERSION' && (
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="Últimos 4 dígitos de tarjeta (ej: 4821)"
                value={editCuentaUltimos4}
                onChange={(e) => setEditCuentaUltimos4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
              />
            )}

            {editCuentaTipo === 'CREDITO' && (
              <div className="space-y-2 pt-1 border-t border-slate-800">
                <input
                  type="number"
                  placeholder="Cupo total aprobado"
                  value={editCuentaCupo}
                  onChange={(e) => setEditCuentaCupo(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    max="31"
                    placeholder="Día corte"
                    value={editCuentaCorte}
                    onChange={(e) => setEditCuentaCorte(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    min="1"
                    max="31"
                    placeholder="Día límite pago"
                    value={editCuentaPagoLim}
                    onChange={(e) => setEditCuentaPagoLim(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            )}

            <button type="submit" disabled={procesando} className="w-full bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-xl text-xs">
              Guardar Cambios
            </button>
          </form>
        </div>
      )}

      {modalPagarCredito && (
        <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-4">
          <form onSubmit={pagarTarjetaCredito} className="bg-slate-900 border border-purple-500/40 rounded-3xl max-w-sm w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-white">Pagar {modalPagarCredito.nombre}</h3>
              <button type="button" onClick={() => setModalPagarCredito(null)}><X size={16} /></button>
            </div>
            <p className="text-xs text-slate-400">
              Descuenta de tu cuenta débito/efectivo y libera cupo en tu tarjeta de crédito.
            </p>
            <DarkSelect
              label="Pagar desde"
              value={pagoCreditoOrigenId}
              onChange={setPagoCreditoOrigenId}
              options={cuentasLiquidas.map((c) => ({ value: c.id, label: etiquetaCuenta(c), sub: formatoCOP(c.saldo_actual) }))}
            />
            <input
              type="number"
              placeholder="Monto a abonar"
              value={pagoCreditoMonto}
              onChange={(e) => setPagoCreditoMonto(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white font-bold"
            />
            <button type="submit" disabled={procesando} className="w-full bg-purple-500 text-slate-950 font-extrabold py-2.5 rounded-xl text-xs">
              Confirmar Pago a Tarjeta
            </button>
          </form>
        </div>
      )}

      {cuentaMicroAjuste && (
        <MicroAjusteModal
          cuenta={cuentaMicroAjuste}
          formatoCOP={formatoCOP}
          onCerrar={() => setCuentaMicroAjuste(null)}
          onAplicado={async () => {
            await cargarTodo();
            if (seccion === 'CUENTAS' && cuentaExtractoActivaId) {
              await cargarExtractoCuenta(cuentaExtractoActivaId);
            }
          }}
        />
      )}

      {modalGastoFijo && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (procesando) return;
              setProcesando(true);
              try {
                await api.post('/finanzas/gastos-fijos', {
                  concepto: gfConcepto,
                  monto_mensual: Number(gfMonto),
                  dia_pago: Number(gfDia),
                  cuenta_id: Number(gfCuentaActivaId),
                  categoria_id: gfCategoriaId ? Number(gfCategoriaId) : null,
                });
                setGfConcepto('');
                setGfMonto('');
                setModalGastoFijo(false);
                await cargarTodo();
                toast('Gasto fijo guardado y proyectado.', 'success');
              } catch (err) {
                toast(err.message, 'error');
              } finally {
                setProcesando(false);
              }
            }}
            className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-3"
          >
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-white">Nuevo Gasto Fijo Mensual</h3>
              <button type="button" onClick={() => setModalGastoFijo(false)}><X size={16} /></button>
            </div>
            <input
              type="text"
              placeholder="Concepto (ej: Arriendo, Mercado, Internet)"
              value={gfConcepto}
              onChange={(e) => setGfConcepto(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                placeholder="Monto mensual"
                value={gfMonto}
                onChange={(e) => setGfMonto(e.target.value)}
                required
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                min="1"
                max="31"
                placeholder="Día pago"
                value={gfDia}
                onChange={(e) => setGfDia(e.target.value)}
                required
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <DarkSelect
              label="Cuenta desde donde pagas"
              value={gfCuentaActivaId}
              onChange={setGfCuentaId}
              options={resumen.cuentas.map((c) => ({ value: c.id, label: etiquetaCuenta(c) }))}
            />
            <DarkSelect
              label="Categoría asociada (opcional)"
              value={gfCategoriaId}
              onChange={setGfCategoriaId}
              options={resumen.categorias.filter((c) => c.tipo === 'GASTO').map((c) => ({ value: c.id, label: c.nombre }))}
            />
            <button type="submit" disabled={procesando} className="w-full bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-xl text-xs">
              Guardar y Proyectar
            </button>
          </form>
        </div>
      )}

      {modalContrato && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form onSubmit={crearContrato} className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-2.5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-white">Registrar Contrato</h3>
              <button type="button" onClick={() => setModalContrato(false)}><X size={16} /></button>
            </div>
            <input
              type="text"
              placeholder="Empresa"
              value={ctEmpresa}
              onChange={(e) => setCtEmpresa(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Cargo / Modalidad"
              value={ctCargo}
              onChange={(e) => setCtCargo(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                placeholder="Pago mensual"
                value={ctMonto}
                onChange={(e) => setCtMonto(e.target.value)}
                required
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                placeholder="Meses"
                value={ctDuracion}
                onChange={(e) => setCtDuracion(e.target.value)}
                required
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <DarkSelect
              label="Frecuencia de pago"
              value={ctFrecuencia}
              onChange={setCtFrecuencia}
              options={[
                { value: 'MENSUAL', label: 'Mensual (1 pago al mes)' },
                { value: 'QUINCENAL', label: 'Quincenal (2 pagos al mes)' },
              ]}
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400">Día de pago 1</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={ctDia1}
                  onChange={(e) => setCtDia1(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white"
                />
              </div>
              {ctFrecuencia === 'QUINCENAL' && (
                <div>
                  <label className="text-[10px] text-slate-400">Día de pago 2</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={ctDia2}
                    onChange={(e) => setCtDia2(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white"
                  />
                </div>
              )}
              <div className={ctFrecuencia === 'QUINCENAL' ? 'col-span-2' : ''}>
                <label className="text-[10px] text-slate-400">Fecha inicio</label>
                <input
                  type="date"
                  value={ctInicio}
                  onChange={(e) => setCtInicio(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-2 py-1.5 text-xs text-white"
                />
              </div>
            </div>
            <DarkSelect
              label="Cuenta donde te consignan"
              value={ctCuentaActivaId}
              onChange={setCtCuentaId}
              options={resumen.cuentas.map((c) => ({ value: c.id, label: etiquetaCuenta(c) }))}
            />
            <label className="flex items-center gap-2 text-xs text-slate-300 pt-1">
              <input
                type="checkbox"
                checked={ctPrestaciones}
                onChange={(e) => setCtPrestaciones(e.target.checked)}
                className="rounded"
              />
              Incluye cesantías y pensión
            </label>
            {ctPrestaciones && (
              <input
                type="number"
                placeholder="Valor estimado cesantías"
                value={ctCesantias}
                onChange={(e) => setCtCesantias(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            )}
            <button type="submit" disabled={procesando} className="w-full bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-xl text-xs">
              Guardar y Proyectar
            </button>
          </form>
        </div>
      )}

      {modalCobrarCt && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form onSubmit={confirmarCobroContrato} className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-white">Confirmar Pago ({modalCobrarCt.empresa})</h3>
              <button type="button" onClick={() => setModalCobrarCt(null)}><X size={16} /></button>
            </div>
            <p className="text-xs text-slate-400">
              Se abonará directamente a <strong>{modalCobrarCt.cuenta_nombre}</strong> y se registrará en tu calendario.
            </p>
            <input
              type="number"
              value={montoCobroCt}
              onChange={(e) => setMontoCobroCt(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white font-bold"
            />
            <button type="submit" disabled={procesando} className="w-full bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-xl text-xs">
              Acreditar Dinero en Cuenta
            </button>
          </form>
        </div>
      )}

      {modalDeuda && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form onSubmit={crearDeuda} className="bg-slate-900 border border-slate-700 rounded-3xl max-w-sm w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-white">
                {editandoDeuda ? 'Editar Préstamo / Deuda' : 'Nuevo Préstamo / Deuda'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalDeuda(false);
                  setEditandoDeuda(null);
                }}
              >
                <X size={16} />
              </button>
            </div>
            <DarkSelect
              value={deudaTipo}
              onChange={setDeudaTipo}
              options={[
                { value: 'POR_PAGAR', label: 'Debo dinero (Por pagar)' },
                { value: 'POR_COBRAR', label: 'Me deben dinero (Por cobrar)' },
              ]}
            />
            <input
              type="text"
              placeholder="Persona o entidad"
              value={deudaPersona}
              onChange={(e) => setDeudaPersona(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Concepto (opcional)"
              value={deudaConcepto}
              onChange={(e) => setDeudaConcepto(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              placeholder="Monto total"
              value={deudaMonto}
              onChange={(e) => setDeudaMonto(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Interés % mensual</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="0"
                  value={deudaTasaInteres}
                  onChange={(e) => setDeudaTasaInteres(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">N° de cuotas</label>
                <input
                  type="number"
                  min="1"
                  placeholder="1"
                  value={deudaCuotas}
                  onChange={(e) => setDeudaCuotas(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Fecha límite (opcional)</label>
              <input
                type="date"
                value={deudaFecha}
                onChange={(e) => setDeudaFecha(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <input
              type="text"
              placeholder="Notas adicionales (opcional)"
              value={deudaNotas}
              onChange={(e) => setDeudaNotas(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <button type="submit" disabled={procesando} className="w-full bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-xl text-xs">
              {editandoDeuda ? 'Guardar Cambios' : 'Guardar Registro'}
            </button>
          </form>
        </div>
      )}

      {modalAbonoDeuda && (
        <AbonoDeudaModal
          deuda={modalAbonoDeuda}
          montoInicial={abonoMonto}
          cuentas={resumen.cuentas}
          etiquetaCuenta={etiquetaCuenta}
          formatoCOP={formatoCOP}
          onCerrar={() => {
            setModalAbonoDeuda(null);
            setAbonoMonto('');
          }}
          onGuardado={cargarTodo}
        />
      )}
    </div>
  );
}

function parsearMontoStr(numStrRaw) {
  let numStr = String(numStrRaw || '').trim();
  if (!numStr) return null;
  // Formato CO/EU: 1.200.000,00 o 42.830
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(numStr)) {
    numStr = numStr.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(numStr)) {
    // Formato US/Bancolombia: 1,673,935.00 o 250,000.00
    numStr = numStr.replace(/,/g, '');
  } else {
    numStr = numStr.replace(',', '.');
  }
  const parsed = Math.round(Number(numStr));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function extraerFechaHoraISO(texto) {
  // 1) DD/MM/YYYY o DD/MM/YY seguido de hora ("a las HH:MM", "- HH:MM a.m/p.m" o "HH:MM AM/PM" como Davipay)
  const m1 = texto.match(
    /(\d{2})\/(\d{2})\/(\d{2,4})(?:\s*(?:a las|-|\s)\s*(\d{1,2}):(\d{2})(?:\s*(a\.?m\.?|p\.?m\.?))?)?/i
  );
  // 2) Formato invertido Bancolombia nómina: "el 18:57 a las 26/11/2026"
  const mInv = texto.match(/el\s+(\d{1,2}):(\d{2})\s+a\s+las\s+(\d{2})\/(\d{2})\/(\d{2,4})/i);

  let dd;
  let mm;
  let yyyy;
  let hh = 12;
  let min = 0;

  if (mInv) {
    hh = Number(mInv[1]);
    min = Number(mInv[2]);
    dd = mInv[3];
    mm = mInv[4];
    yyyy = mInv[5].length === 2 ? `20${mInv[5]}` : mInv[5];
  } else if (m1) {
    dd = m1[1];
    mm = m1[2];
    yyyy = m1[3].length === 2 ? `20${m1[3]}` : m1[3];
    if (m1[4] !== undefined) {
      hh = Number(m1[4]);
      min = Number(m1[5]);
      const ampm = (m1[6] || '').toLowerCase().replace(/\./g, '');
      if (ampm === 'pm' && hh < 12) hh += 12;
      if (ampm === 'am' && hh === 12) hh = 0;
    }
  } else {
    return null;
  }

  return `${yyyy}-${mm}-${dd}T${String(hh).padStart(2, '0')}:${String(min).padStart(2, '0')}:00-05:00`;
}

function limpiarPlaceholdersMacrodroid(str) {
  return String(str || '')
    .replace(/\{(?:not_text|not_text_big|not_text_lines|notification|not_title|not_app_name|not_subtext|sms_message|sms_name)\}/gi, '')
    .trim();
}

function normalizarPayloadMacrodroid(textoRaw, appOpcional = '') {
  const limpio = limpiarPlaceholdersMacrodroid(textoRaw);
  let app = limpiarPlaceholdersMacrodroid(appOpcional);

  // Soporta formato text/plain estructurado desde MacroDroid:
  // APP: Nubank
  // TITULO: Compra aprobada por $15.000,00
  // TEXTO: Tu compra en INV FW...
  // EXTRA: ...
  if (/^\s*(?:APP|TITULO|TEXTO|EXTRA)\s*:/im.test(limpio)) {
    const secciones = { app: '', titulo: '', texto: '', extra: '' };
    let actual = null;
    for (const linea of limpio.split(/\r?\n/)) {
      const m = linea.match(/^\s*(APP|TITULO|TEXTO|EXTRA)\s*:\s*(.*)$/i);
      if (m) {
        actual = m[1].toLowerCase();
        secciones[actual] = m[2].trim();
      } else if (actual) {
        secciones[actual] = secciones[actual] ? `${secciones[actual]}\n${linea}` : linea;
      }
    }
    if (!app && secciones.app) app = secciones.app.trim();
    const partes = [];
    if (secciones.titulo) partes.push(secciones.titulo.trim());
    if (secciones.texto) partes.push(secciones.texto.trim());
    if (secciones.extra) {
      const extraNorm = secciones.extra.trim();
      const yaIncluido = partes.some((p) => p.includes(extraNorm));
      if (!yaIncluido) {
        // Si EXTRA contiene completo a TEXTO (caso típico de Gmail), reemplaza TEXTO para no duplicar
        if (secciones.texto && extraNorm.includes(secciones.texto.trim())) {
          const idx = partes.indexOf(secciones.texto.trim());
          if (idx >= 0) partes[idx] = extraNorm;
        } else {
          partes.push(extraNorm);
        }
      }
    }
    return {
      app,
      texto: partes.join('\n').trim(),
    };
  }

  return { app, texto: limpio };
}

function normalizarTexto(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// Bancos, neobancos, billeteras y tarjetas más usados en Colombia
const BANCOS_COLOMBIA = [
  { keys: ['bancolombia'], nombre: 'Bancolombia' },
  { keys: ['nequi'], nombre: 'Nequi' },
  { keys: ['nu pagamentos', 'nubank', 'nu colombia', 'abre caminos', 'cajita', 'nu '], nombre: 'Nu' },
  { keys: ['daviplata'], nombre: 'Daviplata' },
  { keys: ['davivienda'], nombre: 'Davivienda' },
  { keys: ['peoplepass'], nombre: 'Peoplepass' },
  { keys: ['rappipay', 'rappicard'], nombre: 'RappiPay' },
  { keys: ['bbva'], nombre: 'BBVA' },
  { keys: ['lulobank', 'lulo bank', 'lulo'], nombre: 'Lulo' },
  { keys: ['banco de bogota', 'bancodebogota'], nombre: 'Bogota' },
  { keys: ['banco de occidente', 'bancodeoccidente'], nombre: 'Occidente' },
  { keys: ['banco popular', 'bancopopular'], nombre: 'Popular' },
  { keys: ['av villas', 'avvillas'], nombre: 'AV Villas' },
  { keys: ['falabella'], nombre: 'Falabella' },
  { keys: ['scotiabank', 'colpatria'], nombre: 'Colpatria' },
  { keys: ['itau'], nombre: 'Itau' },
  { keys: ['caja social', 'cajasocial'], nombre: 'Caja Social' },
  { keys: ['banco agrario', 'bancoagrario'], nombre: 'Agrario' },
  { keys: ['bancoomeva'], nombre: 'Bancoomeva' },
  { keys: ['pichincha'], nombre: 'Pichincha' },
  { keys: ['finandina'], nombre: 'Finandina' },
  { keys: ['serfinanza'], nombre: 'Serfinanza' },
  { keys: ['banco w'], nombre: 'Banco W' },
  { keys: ['bancamia'], nombre: 'Bancamia' },
  { keys: ['sudameris', 'gnb sudameris'], nombre: 'Sudameris' },
  { keys: ['uala'], nombre: 'Uala' },
  { keys: ['bold'], nombre: 'Bold' },
  { keys: ['global66'], nombre: 'Global66' },
  { keys: ['dale!', 'dale colombia'], nombre: 'Dale' },
  { keys: ['movii'], nombre: 'Movii' },
  { keys: ['tpaga'], nombre: 'Tpaga' },
  { keys: ['powwi'], nombre: 'Powwi' },
  { keys: ['claro pay', 'claropay'], nombre: 'Claro Pay' },
  { keys: ['mercado pago', 'mercadopago'], nombre: 'Mercado Pago' },
  { keys: ['tarjeta exito', 'tuya'], nombre: 'Tuya' },
  { keys: ['codensa', 'credito facil'], nombre: 'Codensa' },
  { keys: ['alkosto'], nombre: 'Alkosto' },
  { keys: ['sistecredito'], nombre: 'Sistecredito' },
  { keys: ['addi'], nombre: 'Addi' },
];

function detectarBancoEnCadena(textoNorm, esNombreApp = false) {
  if (!textoNorm) return null;
  if (esNombreApp && /^nu$|^nu\b/i.test(textoNorm)) return 'Nu';
  if (esNombreApp && /^dale!?$/i.test(textoNorm)) return 'Dale';
  for (const b of BANCOS_COLOMBIA) {
    if (b.keys.some((k) => textoNorm.includes(k))) {
      return b.nombre;
    }
  }
  return null;
}

function detectarBancoPorApp(appRaw) {
  const a = normalizarTexto(appRaw);
  if (!a) return { banco: null, esCorreo: false };
  if (/(?:gmail|outlook|mail|correo|spark|yahoo|mensajes|messages|sms)/i.test(a)) {
    return { banco: null, esCorreo: true };
  }
  return { banco: detectarBancoEnCadena(a, true), esCorreo: false };
}

function detectarBancoPorCuentasUsuario(textoNorm, appNorm, cuentasNombres = []) {
  if (!Array.isArray(cuentasNombres) || cuentasNombres.length === 0) return null;
  const fuente = `${appNorm} ${textoNorm}`;
  for (const nombreOrig of cuentasNombres) {
    const n = normalizarTexto(nombreOrig);
    if (!n || n.length < 3 || n === 'efectivo') continue;
    const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(fuente)) {
      return nombreOrig;
    }
  }
  return null;
}

// Parser especializado para correos/SMS/comprobantes bancarios en Colombia
export function parsearNotificacionBancaria(textoRaw = '', opciones = {}) {
  const { app, texto: textoBase } = normalizarPayloadMacrodroid(textoRaw, opciones.app);
  const texto = String(textoBase || '').trim();
  if (!texto) return null;

  // Texto en una sola línea (deshace cortes con guion de notificaciones de correo, ej. "des-\nde")
  const textoPlano = texto.replace(/-\s*\r?\n\s*/g, '').replace(/\s+/g, ' ').trim();
  const lower = normalizarTexto(textoPlano);
  const appNorm = normalizarTexto(app);

  // Ignorar transacciones rechazadas/declinadas/fallidas de pasarelas como Davipay
  if (/(?:transaccion|estado)\s*[:\t ]*(?:rechazad|declinad|fallid|anulad|cancelad)/i.test(lower)) {
    return null;
  }

  const nombreUsuarioNorm = normalizarTexto(opciones.nombreUsuario || '');
  const primerNombre = nombreUsuarioNorm.split(/\s+/)[0] || '';

  // 1. Monto: priorizar "Total $..." en recibos detallados (ej. TuLlave/Maas)
  const totalMatch = texto.match(/total\s*[:\t ]*\$\s*([0-9.,]+)/i);
  const montoMatch =
    totalMatch ||
    texto.match(/(?:\$|COP\s*)\s*([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)/i) ||
    texto.match(
      /(?:por|valor|monto|de|envi[oó]|enviaste|transfiri[oó]|transferiste|recibiste|pagaste|pag[oó]|retiraste|compraste|gastaste|consign[oó]|abon[oó])\s+\$?\s*([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]{3,}(?:[.,][0-9]{1,2})?)/i
    );

  const monto = montoMatch ? parsearMontoStr(montoMatch[1]) : null;
  if (!monto) return null;

  // 2. Últimos 4 dígitos de la cuenta/tarjeta ORIGEN (evita capturar cuentas destino)
  const origenMatch =
    textoPlano.match(/(?:desde\s+tu\s+cuenta|de\s+tu\s+t\.(?:deb|cred)\.?|nequi|metodo\s+de\s+pago[^\n]*?)\s*\*{1,6}(\d{4})\b/i) ||
    textoPlano.match(/(?:t\.(?:deb|cred)\.?|tarjeta\s*(?:no\.?|#)?|terminad[ao]\s+en|cta\.?)\s*\*{0,6}(\d{4})\b/i) ||
    textoPlano.match(/\*{1,6}(\d{4})\b/);
  const ultimos_4 = origenMatch ? origenMatch[1] : null;

  // 3. Banco / Billetera origen (catálogo Colombia + APP + matching dinámico contra cuentas del usuario)
  const infoApp = detectarBancoPorApp(app);
  const bancoTexto = detectarBancoEnCadena(lower, false);
  const bancoCuentaUsuario = detectarBancoPorCuentasUsuario(lower, appNorm, opciones.cuentasNombres);
  const banco = bancoTexto || infoApp.banco || bancoCuentaUsuario || null;

  // Si llegó desde Gmail/correo pero no menciona ningún banco, pasarela ni cuenta, ignorar (evita spam/promos)
  if (infoApp.esCorreo && !banco && !ultimos_4 && !lower.includes('davipay') && !lower.includes('tullave')) {
    return null;
  }

  let tipo_cuenta_hint = null;
  if (/(?:medio\s+de\s+pago[^\n]*?credito|t\.?\s*cred|tarjeta\s+de\s+credito|credito\s+(?:mastercard|visa|amex))/i.test(lower)) {
    tipo_cuenta_hint = 'CREDITO';
  } else if (/(?:medio\s+de\s+pago[^\n]*?debito|t\.?\s*deb|cuenta\s+de\s+ahorros)/i.test(lower)) {
    tipo_cuenta_hint = 'DEBITO';
  }

  const fecha_hora = extraerFechaHoraISO(texto);

  // 4. Clasificación inteligente por escenario real
  // A0) Comprobantes de pasarela Davipay (ej. pagos a Tigo/Movistar/Servicios con Tarjeta Crédito/Débito)
  if (lower.includes('davipay')) {
    const comercioDavipay = texto.match(
      /transacci[oó]n\s+en\s+([A-Z0-9ÁÉÍÓÚÑ][A-Za-z0-9ÁÉÍÓÚÑáéíóúñ &.,_-]{2,65}?)(?:\s+transacci[oó]n\s+aceptada|\s+\$|\n|$)/i
    );
    const comercio = comercioDavipay ? comercioDavipay[1].replace(/\s+/g, ' ').trim() : 'Pago Davipay';
    const esServicio = /(?:telecomunicaciones|tigo|movistar|claro|etb|wom|enel|codensa|vanti|acueducto|energia|internet)/i.test(
      `${comercio} ${lower}`
    );
    return {
      tipo: 'GASTO',
      monto,
      descripcion: comercio,
      ultimos_4,
      banco,
      tipo_cuenta_hint,
      destino_tipo: null,
      destino_hint: null,
      categoria_hint: esServicio ? 'Servicios' : null,
      fecha_hora,
    };
  }
  // A) Retiro en cajero -> TRANSFERENCIA a EFECTIVO
  if (lower.includes('retiraste') || lower.includes('retiro en')) {
    const lugarMatch = texto.match(/en\s+([A-Z0-9_ -]{2,30}?)\s+de\s+tu/i);
    return {
      tipo: 'TRANSFERENCIA',
      monto,
      descripcion: lugarMatch ? `Retiro efectivo (${lugarMatch[1].trim()})` : 'Retiro a Efectivo',
      ultimos_4,
      banco,
      destino_tipo: 'EFECTIVO',
      destino_hint: 'Efectivo',
      categoria_hint: null,
      fecha_hora,
    };
  }

  // B) Movimientos internos Nu: Cajita / Respaldo Abre Caminos
  if (lower.includes('respaldo') && lower.includes('abre caminos')) {
    return {
      tipo: 'TRANSFERENCIA',
      monto,
      descripcion: 'Depósito respaldo Nu Abre Caminos',
      ultimos_4,
      banco: 'Nu',
      destino_tipo: 'DEBITO',
      destino_hint: 'Abre Caminos',
      categoria_hint: null,
      fecha_hora,
    };
  }
  if (lower.includes('agregaste dinero a tu cajita')) {
    return {
      tipo: 'TRANSFERENCIA',
      monto,
      descripcion: 'Ahorro en Cajita Nu',
      ultimos_4,
      banco: 'Nu',
      destino_tipo: 'DEBITO',
      destino_hint: 'Cajita',
      categoria_hint: null,
      fecha_hora,
    };
  }

  // C) Recarga TuLlave / TransMilenio
  if (lower.includes('tullave') || lower.includes('transmilenio')) {
    return {
      tipo: 'GASTO',
      monto,
      descripcion: 'Recarga TuLlave (TransMilenio)',
      ultimos_4,
      banco: banco || 'Nequi',
      destino_tipo: null,
      destino_hint: null,
      categoria_hint: 'Transporte',
      fecha_hora,
    };
  }

  // D) Transferencia Bre-B / llave
  if (lower.includes('transferiste') && (lower.includes('llave') || lower.includes('bre-b'))) {
    const destMatch = textoPlano.match(/desde\s+tu\s+cuenta\s+\*?\d+\s+a\s+([A-ZÁÉÍÓÚÑ ]{3,40}?)\s+el\s+\d{2}\//i);
    const llaveMatch = textoPlano.match(/llave\s+([@A-Za-z0-9._-]+)/i);
    const destinatario = destMatch ? destMatch[1].trim() : '';
    const destNorm = destinatario.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const esMismoTitular =
      (primerNombre && primerNombre.length >= 3 && destNorm.includes(primerNombre)) ||
      (llaveMatch && lower.includes(llaveMatch[1].toLowerCase()) && Array.isArray(opciones.llavesPropias) && opciones.llavesPropias.includes(llaveMatch[1].toLowerCase()));

    if (esMismoTitular) {
      return {
        tipo: 'TRANSFERENCIA',
        monto,
        descripcion: llaveMatch ? `Transferencia Bre-B (${llaveMatch[1]})` : 'Transferencia Bre-B propia',
        ultimos_4,
        banco,
        destino_tipo: 'DEBITO',
        destino_hint: 'Nu',
        categoria_hint: null,
        fecha_hora,
      };
    }

    return {
      tipo: 'GASTO',
      monto,
      descripcion: destinatario ? `Pago Bre-B a ${destinatario}` : 'Transferencia Bre-B',
      ultimos_4,
      banco,
      destino_tipo: null,
      destino_hint: null,
      categoria_hint: 'Ropa/Compras',
      fecha_hora,
    };
  }

  // E) Transferencia / envío a cuenta o persona (Bancolombia, Nu, Nequi)
  if (lower.includes('transferiste') || lower.includes('enviaste')) {
    const ctaDest = textoPlano.match(/a\s+la\s+cuenta\s+\*?(\d+)/i);
    const personaDest = textoPlano.match(
      /(?:enviaste|transferiste)\s+(?:un\s+\w+\s+por\s+)?\$?[0-9.,]+\s+a\s+([A-Za-zÁÉÍÓÚÑáéíóúñ0-9 ._-]{2,45}?)(?:\s+(?:el|desde|por|con|a\s+la|a\s+tu|\d{2}\/)|[.,\n]|$)/i
    );
    return {
      tipo: 'GASTO',
      monto,
      descripcion: ctaDest
        ? `Transferencia a cta *${ctaDest[1].slice(-4)}`
        : personaDest
        ? `Envío a ${personaDest[1].trim()}`
        : lower.includes('enviaste')
        ? 'Envío de dinero'
        : 'Transferencia enviada',
      ultimos_4,
      banco,
      tipo_cuenta_hint: tipo_cuenta_hint || 'DEBITO',
      destino_tipo: null,
      destino_hint: null,
      categoria_hint: null,
      fecha_hora,
    };
  }

  // F) Ingresos (nómina, pagos recibidos)
  const palabrasIngreso = ['recibiste', 'te envio', 'te transfirio', 'abono', 'consignacion', 'nomina', 'pago recibido', 'ingreso', 'te consignaron'];
  if (palabrasIngreso.some((p) => lower.includes(p))) {
    const remitenteAntes = texto.match(
      /(?:^|\n)\s*([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ ._-]{2,40}?)\s+te\s+(?:envi[oó]|transfiri[oó]|pag[oó]|consign[oó])/i
    );
    const deMatch = textoPlano.match(/de\s+([A-Z0-9][A-Za-z0-9ÁÉÍÓÚÑáéíóúñ &._-]{2,35}?)(?:\s+(?:a\s+tu|el|en)|[.,\n]|$)/i);
    const remitente = remitenteAntes ? remitenteAntes[1].trim() : deMatch ? deMatch[1].trim() : '';
    return {
      tipo: 'INGRESO',
      monto,
      descripcion: remitente ? `Pago de ${remitente}` : 'Ingreso recibido',
      ultimos_4,
      banco,
      tipo_cuenta_hint: tipo_cuenta_hint || 'DEBITO',
      destino_tipo: null,
      destino_hint: null,
      categoria_hint: lower.includes('pago') || lower.includes('nomina') ? 'Salario' : null,
      fecha_hora,
    };
  }

  // G) Gasto general / compra en comercio
  const comercioMatch = texto.match(
    /(?:en|comercio|establecimiento)\s+([A-Z0-9][A-Za-z0-9ÁÉÍÓÚÑáéíóúñ &._-]{2,35}?)(?:\s+(?:el|por|con|desde|de\s+tu|\d{2}\/|\$)|[.,\n]|$)/i
  );
  return {
    tipo: 'GASTO',
    monto,
    descripcion: comercioMatch ? comercioMatch[1].trim() : texto.slice(0, 60).replace(/\s+/g, ' ').trim(),
    ultimos_4,
    banco,
    destino_tipo: null,
    destino_hint: null,
    categoria_hint: null,
    fecha_hora,
  };
}

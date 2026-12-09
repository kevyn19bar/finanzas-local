export const PREFERENCIAS_DEFAULT = {
  acento: '#9cef43',
  fondo: '#020617',
  fuente: 'sans',     // 'sans' | 'geometric' | 'mono'
  escala: 'mediano',  // 'pequeno' | 'mediano' | 'grande'
  densidad: 'normal', // 'compacta' | 'normal' | 'espaciosa'
  radio: 'estandar',  // 'compacto' | 'estandar' | 'capsula'
  tono: 'chime',      // 'chime' | 'pulso' | 'cristal' | 'doble' | 'silencio'
  vibracion: true,
  antelacion_min: 30,
};

export function obtenerPreferenciasLocal() {
  try {
    const raw = localStorage.getItem('organiprok_prefs');
    return raw ? { ...PREFERENCIAS_DEFAULT, ...JSON.parse(raw) } : PREFERENCIAS_DEFAULT;
  } catch {
    return PREFERENCIAS_DEFAULT;
  }
}

export function aplicarPreferenciasDOM(prefs) {
  const p = { ...PREFERENCIAS_DEFAULT, ...prefs };
  localStorage.setItem('organiprok_prefs', JSON.stringify(p));

  const root = document.documentElement;
  root.style.setProperty('--app-accent', p.acento);
  root.style.setProperty('--app-bg', p.fondo);

  // Escala tipográfica raíz (rem)
  const escalas = { pequeno: '14px', mediano: '16px', grande: '18px' };
  root.style.fontSize = escalas[p.escala] || '16px';

  // Familia tipográfica
  const fuentes = {
    sans: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    geometric: '"Trebuchet MS", "Segoe UI", sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  };
  root.style.setProperty('--app-font', fuentes[p.fuente] || fuentes.sans);

  // Radio de tarjetas
  const radios = { compacto: '0.75rem', estandar: '1.25rem', capsula: '1.75rem' };
  root.style.setProperty('--app-radius', radios[p.radio] || '1.25rem');

  // Densidad
  const densidades = { compacta: '0.65rem', normal: '1rem', espaciosa: '1.35rem' };
  root.style.setProperty('--app-pad', densidades[p.densidad] || '1rem');
}

let sharedAudioCtx = null;

function obtenerAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

// Sintetizador Web Audio API para tonos de notificación sin archivos externos
export function reproducirTono(tipo = 'chime', vibrar = true) {
  if (vibrar && typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([40, 30, 40]);
  }
  if (tipo === 'silencio') return;

  try {
    const ctx = obtenerAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tocarNota = (freq, inicio, duracion, wave = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, inicio);
      gain.gain.setValueAtTime(0.18, inicio);
      gain.gain.exponentialRampToValueAtTime(0.001, inicio + duracion);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(inicio);
      osc.stop(inicio + duracion);
    };

    if (tipo === 'chime') {
      tocarNota(587.33, now, 0.18, 'sine');       // D5
      tocarNota(880.0, now + 0.12, 0.28, 'sine'); // A5
    } else if (tipo === 'pulso') {
      tocarNota(440.0, now, 0.15, 'triangle');
    } else if (tipo === 'cristal') {
      tocarNota(1046.5, now, 0.25, 'sine');
      tocarNota(1318.5, now + 0.08, 0.3, 'sine');
    } else if (tipo === 'doble') {
      tocarNota(660, now, 0.1, 'square');
      tocarNota(660, now + 0.16, 0.14, 'square');
    }
  } catch {
    // Ignorar si el navegador bloquea audio sin interacción previa
  }
}
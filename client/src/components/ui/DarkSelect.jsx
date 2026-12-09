import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

// Selector oscuro personalizado reutilizable (evita menús blancos nativos en móvil)
export default function DarkSelect({ label, options, value, onChange, placeholder = 'Seleccionar...' }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => String(o.value) === String(value));

  return (
    <div className="relative">
      {label && <label className="text-[11px] text-slate-400 block mb-1">{label}</label>}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-semibold flex items-center justify-between"
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <ChevronDown size={14} className={`text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 mt-1 bg-slate-800 border border-slate-700 rounded-xl overflow-hidden divide-y divide-slate-700/60 shadow-2xl z-40 max-h-48 overflow-y-auto">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className={`w-full px-3 py-2.5 text-xs text-left flex justify-between items-center ${
                String(opt.value) === String(value)
                  ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                  : 'text-slate-200 hover:bg-slate-700/50'
              }`}
            >
              <span className="truncate">{opt.label}</span>
              {opt.sub && <span className="text-[10px] text-slate-400 shrink-0 ml-2">{opt.sub}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

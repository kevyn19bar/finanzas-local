const fmtFecha = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function hoyBogotaISO(fecha = new Date()) {
  return fmtFecha.format(fecha);
}

export function diasAtrasBogotaISO(dias) {
  const [y, m, d] = hoyBogotaISO().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - dias));
  return dt.toISOString().slice(0, 10);
}

// Formatea columnas DATE ('YYYY-MM-DD' o 'YYYY-MM-DDT00:00:00.000Z') sin desfase UTC-5
export function formatearFechaSolo(fechaStr) {
  if (!fechaStr) return '';
  const iso = String(fechaStr).slice(0, 10);
  const partes = iso.split('-');
  if (partes.length !== 3) return iso;
  const [anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
}

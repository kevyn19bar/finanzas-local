const fmtFecha = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function hoyBogotaISO(fecha = new Date()) {
  return fmtFecha.format(fecha);
}

export function partesHoyBogota(fecha = new Date()) {
  const [anio, mes, dia] = hoyBogotaISO(fecha).split('-').map(Number);
  return { anio, mes, dia };
}

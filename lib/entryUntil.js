// lib/entryUntil.js
// «Entrada con lista hasta» (guestList.entryUntil): el club escribe solo una
// hora (HH:MM, hora de Madrid) y aquí se convierte en la fecha que guarda el
// backend. Las noches van de 06:00 a 06:00: la hora es la primera vez que el
// reloj de Madrid marca HH:MM desde el inicio del evento, así que una hora
// anterior a la de inicio cuenta como del día siguiente (inicio 23:30, «02:30»
// -> 02:30 del día siguiente).

const TZ = 'Europe/Madrid';
const DAY = 864e5;

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Fecha y hora de Madrid de un instante: { y, m, d, hh, mi } (números). */
export function madridParts(ms) {
  const out = {};
  for (const p of partsFmt.formatToParts(new Date(ms))) if (p.type !== 'literal') out[p.type] = Number(p.value);
  return { y: out.year, m: out.month, d: out.day, hh: out.hour, mi: out.minute };
}

/** Instante (ms) en que Madrid marca y-m-d hh:mi (con el cambio de hora en cuenta). */
export function madridToMs(y, m, d, hh, mi) {
  const wall = Date.UTC(y, m - 1, d, hh, mi);
  let ms = wall;
  for (let i = 0; i < 3; i++) {
    const p = madridParts(ms);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mi);
    if (shown === wall) break;
    ms += wall - shown;
  }
  return ms;
}

/** 'HH:MM' válido -> { hh, mi }; si no, null. */
export function parseTime(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mi = Number(m[2]);
  return hh <= 23 && mi <= 59 ? { hh, mi } : null;
}

const startMsOf = (event) => {
  const t = new Date(event?.startAt || event?.date || '').getTime();
  return Number.isFinite(t) ? t : null;
};

/**
 * 'HH:MM' + evento -> fecha ISO de entryUntil. null si la hora no es válida o
 * el evento no tiene fecha de inicio.
 */
export function entryUntilISO(time, event) {
  const t = parseTime(time);
  const start = startMsOf(event);
  if (!t || start === null) return null;
  const s = madridParts(start);
  let ms = madridToMs(s.y, s.m, s.d, t.hh, t.mi);
  if (ms < start) {
    const next = new Date(Date.UTC(s.y, s.m - 1, s.d) + DAY);
    ms = madridToMs(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), t.hh, t.mi);
  }
  return new Date(ms).toISOString();
}

/** entryUntil guardado -> 'HH:MM' de Madrid para el campo ('' si no hay). */
export function entryUntilToTime(iso) {
  if (!iso) return '';
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '';
  const p = madridParts(ms);
  return `${String(p.hh).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}

const previewFmt = new Intl.DateTimeFormat('es-ES', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** «sáb, 21 dic, 02:30» (hora de Madrid), para que el club vea qué día cuenta. */
export function entryUntilPreview(iso) {
  const ms = new Date(iso || '').getTime();
  return Number.isFinite(ms) ? previewFmt.format(new Date(ms)) : '';
}

// Fechas de la lista de eventos de la puerta (/scanner y /puerta/[slug]).
// "jue 1 oct · 12:00 – 19:00" (si acaba el mismo día solo se muestra la hora de fin).
const dayFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

export const toDate = (d) => {
  if (!d) return null;
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? null : dt;
};
const fmtDay = (dt) => {
  const p = Object.fromEntries(dayFmt.formatToParts(dt).map(({ type, value }) => [type, value.replace(/\.$/, '')]));
  return `${p.weekday} ${p.day} ${p.month}`;
};
export const fmtDate = (d) => {
  const dt = toDate(d);
  return dt ? `${fmtDay(dt)} · ${timeFmt.format(dt)}` : '';
};
export const fmtRange = (start, end) => {
  const s = toDate(start);
  const e = toDate(end);
  if (!s) return '';
  if (!e) return fmtDate(s);
  return `${fmtDate(s)} – ${s.toDateString() === e.toDateString() ? timeFmt.format(e) : fmtDate(e)}`;
};
export const fmtTimeRange = (start, end) => {
  const s = toDate(start);
  const e = toDate(end);
  if (!s) return '';
  return e ? `${timeFmt.format(s)} – ${timeFmt.format(e)}` : timeFmt.format(s);
};

/** Separa la lista de /api/checkin/events en «Hoy» (en curso o empieza hoy) y «Próximos». */
export function splitTodayUpcoming(events, now = new Date()) {
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const today = [];
  const upcoming = [];
  for (const ev of events || []) {
    const s = toDate(ev.startAt);
    if (!s || s <= endOfToday) today.push(ev);
    else upcoming.push(ev);
  }
  return { today, upcoming };
}

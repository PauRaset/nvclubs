// lib/checkins.js
// Check-ins del club, tal como los devuelve
//   GET /api/clubs/:id/checkins/summary?from=YYYY-MM-DD&to=YYYY-MM-DD
//   -> { total, byEvent: [{ eventId, title, checkins, byStaff: [{ name, type, checkins }] }] }
// (entradas y lista escaneadas con éxito; from/to en días UTC, ambos incluidos).
import { api } from '@/lib/apiClient';
import { eventEndMs, eventStartMs, ordersForEvent, salesTotals } from '@/lib/eventMetrics';

const DAY = 864e5;

/** 'YYYY-MM-DD' en UTC (el backend compara los días en UTC). */
export function utcDay(ms) {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

/** Últimos 30 días, hoy incluido (mismo periodo que las ventas de Inicio). */
export function last30Range(now = Date.now()) {
  return { from: utcDay(now - 30 * DAY), to: utcDay(now) };
}

/**
 * Días alrededor de un evento para pedir solo sus check-ins: desde el día
 * anterior al inicio hasta dos días después del final (o del inicio). Sin
 * fecha, {} (todo el historial).
 */
export function eventRange(ev) {
  const start = eventStartMs(ev);
  if (start === null) return {};
  const end = Math.max(start, eventEndMs(ev) ?? start);
  return { from: utcDay(start - DAY), to: utcDay(end + 2 * DAY) };
}

/** Normaliza la respuesta: { total, byEvent } siempre con números. */
export function normalizeSummary(data) {
  const byEvent = (Array.isArray(data?.byEvent) ? data.byEvent : []).map((e) => ({
    eventId: String(e?.eventId || ''),
    title: String(e?.title || ''),
    checkins: Number(e?.checkins) || 0,
    byStaff: (Array.isArray(e?.byStaff) ? e.byStaff : []).map((s) => ({
      name: s?.name ? String(s.name) : '',
      type: s?.type ? String(s.type) : '',
      checkins: Number(s?.checkins) || 0,
    })),
  }));
  const total = Number(data?.total);
  return { total: Number.isFinite(total) ? total : byEvent.reduce((n, e) => n + e.checkins, 0), byEvent };
}

/** null si no se ha podido cargar (la pantalla sigue sin el dato). */
export async function getCheckinsSummary(clubId, { from, to } = {}) {
  if (!clubId) return null;
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const q = qs.toString();
  const r = await api(`/api/clubs/${encodeURIComponent(clubId)}/checkins/summary${q ? `?${q}` : ''}`).catch(() => null);
  return r?.ok ? normalizeSummary(r.data) : null;
}

/** Check-ins de un evento dentro del resumen (0 si no tiene). */
export function eventCheckins(summary, id) {
  const key = String(id || '');
  return summary?.byEvent?.find((e) => e.eventId === key) || { eventId: key, title: '', checkins: 0, byStaff: [] };
}

/**
 * Quién escaneó, para la tarjeta «Puerta»:
 *   door -> el nombre del portero; key -> «Clave antigua»; club -> «Panel del club»;
 *   sin dato (registros anteriores) -> «Sin registrar».
 */
export function staffLabel(row) {
  if (row?.type === 'key') return 'Clave antigua';
  if (row?.type === 'club') return 'Panel del club';
  if (row?.name) return row.name;
  return 'Sin registrar';
}

/**
 * Filas de la tarjeta «Puerta», de más a menos check-ins. Las que comparten
 * etiqueta (p. ej. varias sesiones del club) se suman.
 */
export function staffRows(byStaff) {
  const map = new Map();
  for (const s of Array.isArray(byStaff) ? byStaff : []) {
    const label = staffLabel(s);
    const key = `${s?.type || ''}|${label}`;
    const prev = map.get(key);
    if (prev) prev.checkins += Number(s?.checkins) || 0;
    else map.set(key, { key, label, type: s?.type || '', checkins: Number(s?.checkins) || 0 });
  }
  const rank = { door: 0, club: 1, key: 2, '': 3 };
  return [...map.values()]
    .filter((r) => r.checkins > 0)
    .sort((a, b) => b.checkins - a.checkins || (rank[a.type] ?? 3) - (rank[b.type] ?? 3) || a.label.localeCompare(b.label, 'es'));
}

/** Entradas emitidas de un evento según sus pedidos pagados: tandas + lista (pagada y gratis). */
export function issuedTickets(orders) {
  const t = salesTotals(orders);
  return t.tickets + t.listFree;
}

/**
 * % de asistencia: check-ins / entradas emitidas de los mismos eventos. Solo
 * si cuadra: con entradas emitidas y sin más check-ins que entradas (si no, null).
 * rows: [{ eventId, checkins }] (byEvent del resumen o un solo evento).
 */
export function attendancePct(rows, orders) {
  let checkins = 0;
  let issued = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const n = issuedTickets(ordersForEvent(orders, r.eventId));
    if (n <= 0) continue; // evento sin pedidos conocidos: no entra en la cuenta
    issued += n;
    checkins += Number(r.checkins) || 0;
  }
  if (issued <= 0 || checkins > issued) return null;
  return Math.round((checkins / issued) * 100);
}

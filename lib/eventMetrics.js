// lib/eventMetrics.js
// Cálculos sobre los datos que ya devuelve el backend (eventos de /api/events/mine
// o /api/events/:id y pedidos de /api/clubs/:id/orders). Sin peticiones.

import { ACCESS_TYPE_OPTIONS, DEFAULT_EVENT_MIN_AGE } from '@/lib/eventAccess';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
// Igual que el backend (routes/eventRoutes.js, eventTimes): sin endAt, un evento
// termina 12 h después de empezar.
const DEFAULT_DURATION_MS = 12 * HOUR;

/* ------------------------------ Fechas ------------------------------ */

export function eventStartMs(ev) {
  const raw = ev?.startAt || ev?.date || ev?.startsAt || null;
  const t = raw ? new Date(raw).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
}

export function eventEndMs(ev) {
  const raw = ev?.endAt || ev?.endsAt || null;
  const t = raw ? new Date(raw).getTime() : NaN;
  if (Number.isFinite(t)) return t;
  const start = eventStartMs(ev);
  return start === null ? null : start + DEFAULT_DURATION_MS;
}

/** 'live' | 'upcoming' | 'past' | 'nodate' */
export function eventPhase(ev, now = Date.now()) {
  const start = eventStartMs(ev);
  if (start === null) return 'nodate';
  const end = eventEndMs(ev);
  if (start <= now && now < end) return 'live';
  if (start > now) return 'upcoming';
  return 'past';
}

/** En curso primero; después los futuros por fecha; los que no tienen fecha, al final. */
export function upcomingEvents(events, now = Date.now()) {
  const list = Array.isArray(events) ? events : [];
  const rank = { live: 0, upcoming: 1, nodate: 2 };
  return list
    .filter((ev) => eventPhase(ev, now) !== 'past')
    .sort((a, b) => {
      const pa = rank[eventPhase(a, now)];
      const pb = rank[eventPhase(b, now)];
      if (pa !== pb) return pa - pb;
      return (eventStartMs(a) || 0) - (eventStartMs(b) || 0);
    });
}

/** El evento en curso; si no hay, el próximo con fecha. */
export function featuredEvent(events, now = Date.now()) {
  return upcomingEvents(events, now).find((ev) => eventPhase(ev, now) !== 'nodate') || null;
}

const dateFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const shortDateFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });

/** «sáb, 19 dic · 23:30» (o «Sin fecha»). */
export function formatEventDate(ev) {
  const start = eventStartMs(ev);
  if (start === null) return 'Sin fecha';
  const d = new Date(start);
  return `${dateFmt.format(d)} · ${timeFmt.format(d)}`;
}

/** «sáb, 19 dic · 23:30 – 05:30». */
export function formatEventDateRange(ev) {
  const start = eventStartMs(ev);
  if (start === null) return 'Sin fecha';
  const rawEnd = ev?.endAt || ev?.endsAt;
  const base = formatEventDate(ev);
  if (!rawEnd) return base;
  const end = new Date(rawEnd);
  if (Number.isNaN(end.getTime())) return base;
  const sameDayish = end.getTime() - start < DAY;
  return sameDayish ? `${base} – ${timeFmt.format(end)}` : `${base} – ${shortDateFmt.format(end)} ${timeFmt.format(end)}`;
}

/** Días naturales (no de 24 h) hasta el inicio: 0 hoy, 1 mañana… */
export function daysUntil(ev, now = Date.now()) {
  const start = eventStartMs(ev);
  if (start === null) return null;
  const a = new Date(now); a.setHours(0, 0, 0, 0);
  const b = new Date(start); b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / DAY);
}

/** «Ahora» | «Próximo · hoy» | «Próximo · mañana» | «Próximo · en 3 días». */
export function featuredLabel(ev, now = Date.now()) {
  if (eventPhase(ev, now) === 'live') return 'Ahora';
  const n = daysUntil(ev, now);
  if (n === null) return 'Sin fecha';
  if (n <= 0) return 'Próximo · hoy';
  if (n === 1) return 'Próximo · mañana';
  return `Próximo · en ${n} días`;
}

const rtf = new Intl.RelativeTimeFormat('es-ES', { numeric: 'auto' });
/** «hace 5 minutos», «ayer», «hace 3 días». */
export function timeAgo(value, now = Date.now()) {
  const t = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(t)) return '';
  const diff = t - now;
  const abs = Math.abs(diff);
  if (abs < 60e3) return 'ahora mismo';
  if (abs < HOUR) return rtf.format(Math.round(diff / 60e3), 'minute');
  if (abs < DAY) return rtf.format(Math.round(diff / HOUR), 'hour');
  if (abs < 30 * DAY) return rtf.format(Math.round(diff / DAY), 'day');
  return shortDateFmt.format(new Date(t));
}

/* --------------------------- Datos del evento --------------------------- */

export function eventId(ev) {
  return String(ev?._id || ev?.id || '');
}

export function eventImage(ev) {
  const url = ev?.imageUrl || '';
  return typeof url === 'string' && /^https?:\/\//.test(url) ? url : '';
}

export function hasLocation(ev) {
  return !!(String(ev?.street || '').trim() || String(ev?.city || '').trim() || String(ev?.geoFormatted || '').trim());
}

export function minAgeLabel(ev) {
  const n = Number(ev?.minAge);
  return `+${Number.isFinite(n) && n > 0 ? n : DEFAULT_EVENT_MIN_AGE}`;
}

export function accessTypeLabel(ev) {
  const opt = ACCESS_TYPE_OPTIONS.find((o) => o.value === ev?.accessType);
  return opt ? opt.label : '';
}

export function attendeesCount(ev) {
  const n = Number(ev?.attendeesCount);
  if (Number.isFinite(n)) return n;
  return Array.isArray(ev?.attendees) ? ev.attendees.length : 0;
}

/**
 * Vendidas y aforo. sold = ticketsSold (contador del backend). capacity = el
 * aforo del evento; si no tiene y todas las tandas tienen cantidad, la suma de
 * las tandas; si no, null (sin límite).
 */
export function eventCapacity(ev) {
  const sold = Number(ev?.ticketsSold) || 0;
  const cap = Number(ev?.capacity) || 0;
  if (cap > 0) return { sold, capacity: cap };
  const tiers = Array.isArray(ev?.ticketTiers) ? ev.ticketTiers : [];
  if (tiers.length && tiers.every((t) => Number(t?.quantity) > 0)) {
    return { sold, capacity: tiers.reduce((s, t) => s + Number(t.quantity), 0) };
  }
  return { sold, capacity: null };
}

/**
 * Estado de venta para la etiqueta del evento:
 * { label, tone } con label Sin fecha | Borrador | En curso | Finalizado | Gratis | Agotado | A la venta
 */
export function saleStatus(ev, now = Date.now()) {
  const phase = eventPhase(ev, now);
  if (phase === 'nodate') return { label: 'Sin fecha', tone: 'neutral' };
  if (ev?.isPublished === false) return { label: 'Borrador', tone: 'neutral' };
  if (phase === 'live') return { label: 'En curso', tone: 'success' };
  if (phase === 'past') return { label: 'Finalizado', tone: 'neutral' };
  if (ev?.accessType && ev.accessType !== 'paid') return { label: 'Gratis', tone: 'info' };
  if (ev?.soldOut === true) return { label: 'Agotado', tone: 'warning' };
  return { label: 'A la venta', tone: 'success' };
}

/* -------------------------------- Pedidos -------------------------------- */

export function ordersList(payload) {
  return Array.isArray(payload?.orders) ? payload.orders : Array.isArray(payload) ? payload : [];
}

const itemsOf = (order) => (Array.isArray(order?.items) ? order.items : []);

/** Importe de las entradas (sin la comisión de NightVibe, que no va en items), en céntimos. */
export function orderGrossCents(order) {
  return itemsOf(order).reduce((s, it) => s + (Number(it?.unitAmount) || 0) * (Number(it?.qty) || 0), 0);
}

export function orderTickets(order) {
  const fromItems = itemsOf(order).reduce((s, it) => s + (Number(it?.qty) || 0), 0);
  return fromItems || Number(order?.qty) || 0;
}

/**
 * Lo que cuenta como ingreso (como en el panel desde la fase 0): solo pedidos
 * pagados, descontando reembolsos parciales (refundedCents).
 */
export function orderNetCents(order) {
  if (order?.status !== 'paid') return 0;
  return Math.max(0, orderGrossCents(order) - (Number(order?.refundedCents) || 0));
}

export function isPaid(order) {
  return order?.status === 'paid';
}

/** El backend no filtra pedidos por evento: se filtran aquí. */
export function ordersForEvent(orders, id) {
  const key = String(id || '');
  return (Array.isArray(orders) ? orders : []).filter((o) => String(o?.eventId || '') === key);
}

/** { cents, tickets, orders } de los pedidos pagados. */
export function salesTotals(orders) {
  return (Array.isArray(orders) ? orders : []).reduce(
    (acc, o) => {
      if (!isPaid(o)) return acc;
      acc.cents += orderNetCents(o);
      acc.tickets += orderTickets(o);
      acc.orders += 1;
      return acc;
    },
    { cents: 0, tickets: 0, orders: 0 }
  );
}

export function ordersBetween(orders, fromMs, toMs) {
  return (Array.isArray(orders) ? orders : []).filter((o) => {
    const t = o?.createdAt ? new Date(o.createdAt).getTime() : NaN;
    return Number.isFinite(t) && t >= fromMs && t < toMs;
  });
}

/** Ventas pagadas por día natural, de más antiguo a hoy. -> [{ key, date, tickets, cents, isToday }] */
export function dailySales(orders, days = 14, now = Date.now()) {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const out = [];
  const byKey = new Map();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today); d.setDate(today.getDate() - i);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const row = { key, date: d, tickets: 0, cents: 0, isToday: i === 0 };
    byKey.set(key, row);
    out.push(row);
  }
  for (const o of Array.isArray(orders) ? orders : []) {
    if (!isPaid(o) || !o?.createdAt) continue;
    const d = new Date(o.createdAt);
    const row = byKey.get(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
    if (!row) continue;
    row.tickets += orderTickets(o);
    row.cents += orderNetCents(o);
  }
  return out;
}

/**
 * Filas de «Entradas por tanda». Ingresos por tanda con los pedidos pagados del
 * evento (tierId del pedido o ticketTypeId de cada línea); un reembolso parcial
 * se reparte entre las líneas del pedido.
 */
export function tierRows(ev, orders) {
  const tiers = Array.isArray(ev?.ticketTiers) ? ev.ticketTiers : [];
  const revenue = new Map();
  for (const o of Array.isArray(orders) ? orders : []) {
    if (!isPaid(o)) continue;
    const gross = orderGrossCents(o);
    const net = orderNetCents(o);
    const ratio = gross > 0 ? net / gross : 0;
    const items = itemsOf(o);
    if (!items.length && o?.tierId) {
      revenue.set(String(o.tierId), (revenue.get(String(o.tierId)) || 0) + net);
      continue;
    }
    for (const it of items) {
      const key = String(it?.ticketTypeId || o?.tierId || '');
      if (!key) continue;
      const cents = (Number(it?.unitAmount) || 0) * (Number(it?.qty) || 0) * ratio;
      revenue.set(key, (revenue.get(key) || 0) + cents);
    }
  }
  return [...tiers]
    .sort((a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0))
    .map((t) => {
      const quantity = Number(t?.quantity) || 0; // 0 = sin límite
      const sold = Number(t?.sold) || 0;
      let status = { label: 'A la venta', tone: 'success' };
      if (t?.active === false) status = { label: 'Pausada', tone: 'neutral' };
      else if (quantity > 0 && sold >= quantity) status = { label: 'Agotada', tone: 'warning' };
      return {
        id: String(t?.tierId || t?.name || ''),
        name: t?.name || 'Entrada',
        priceEUR: Number(t?.priceEUR) || 0,
        sold,
        quantity: quantity || null,
        cents: Math.round(revenue.get(String(t?.tierId || '')) || 0),
        status,
      };
    });
}

/** «General × 2» (nombre de la tanda o de la línea del pedido). */
export function orderLabel(order) {
  const items = itemsOf(order);
  const name = order?.tierName || items[0]?.name || 'Entrada';
  return `${name} × ${orderTickets(order)}`;
}

/** Variación en % entre dos periodos (null si el anterior es 0). */
export function deltaPct(current, previous) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export const centsToEUR = (cents) => (Number(cents) || 0) / 100;

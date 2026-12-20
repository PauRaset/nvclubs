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

// «Voy» del evento. Los endpoints públicos (/api/events, /api/events/:id…) ya no
// mandan el array attendees, solo attendeesCount; el array queda de respaldo.
/**
 * ¿Puede esta cuenta editar y borrar el evento? GET /api/events/mine trae
 * canEdit (el mismo permiso que PUT/DELETE: lo creó esta cuenta). Si no llega
 * (backend anterior), true: como antes, y el backend sigue diciendo que no.
 */
export function canEditEvent(ev) {
  return ev?.canEdit !== false;
}

export function attendeesCount(ev) {
  const n = Number(ev?.attendeesCount ?? ev?.attendees?.length ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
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

/** Pedidos de un evento dentro de la lista de todo el club (Inicio y Eventos). La ficha ya los pide con ?eventId=. */
export function ordersForEvent(orders, id) {
  const key = String(id || '');
  return (Array.isArray(orders) ? orders : []).filter((o) => String(o?.eventId || '') === key);
}

/* ------------------------- Lista de promotores ------------------------- */
// Pedidos de la lista: channel 'list' (con promoterId y promoterCode).
//  - Lista gratis: pedido «paid» de 0 € sin líneas (qty 1).
//  - Lista de precio reducido: pedido pagado con una línea «Lista · CÓDIGO».
// En el backend, la venta de la lista reducida SIEMPRE suma a ticketsSold y la
// gratis solo si guestList.consumesEventCapacity: el aforo (eventCapacity) ya
// las incluye y aquí no se vuelven a sumar.

export const isListOrder = (order) => order?.channel === 'list';

/** Entrada de lista de precio reducido pagada. */
export function isPaidListOrder(order) {
  return isListOrder(order) && isPaid(order) && orderGrossCents(order) > 0;
}

/** Apuntado gratis a la lista (pedido «paid» de 0 €). */
export function isFreeListOrder(order) {
  return isListOrder(order) && isPaid(order) && orderGrossCents(order) === 0;
}

/**
 * Ventas pagadas: { cents, tickets, orders, generalCents, generalTickets,
 * listPaid, listCents, listFree }. Los apuntados gratis a la lista no son
 * ventas: no suman a tickets ni a orders (van en listFree).
 * cents = generalCents + listCents; tickets = generalTickets + listPaid.
 */
export function salesTotals(orders) {
  return (Array.isArray(orders) ? orders : []).reduce(
    (acc, o) => {
      if (!isPaid(o)) return acc;
      const tickets = orderTickets(o);
      if (isFreeListOrder(o)) {
        acc.listFree += tickets;
        return acc;
      }
      const cents = orderNetCents(o);
      acc.cents += cents;
      acc.tickets += tickets;
      acc.orders += 1;
      if (isListOrder(o)) {
        acc.listPaid += tickets;
        acc.listCents += cents;
      } else {
        acc.generalTickets += tickets;
        acc.generalCents += cents;
      }
      return acc;
    },
    { cents: 0, tickets: 0, orders: 0, generalCents: 0, generalTickets: 0, listPaid: 0, listCents: 0, listFree: 0 }
  );
}

/**
 * Lo que Inicio, Eventos y la ficha enseñan de un evento (mismo cálculo en todas):
 *  - sold / capacity: el aforo (ticketsSold del backend: tandas + lista pagada +
 *    lista gratis si cuenta para el aforo).
 *  - cents / tickets: ingresos y entradas pagadas (tandas + lista pagada).
 *  - listInCapacity: plazas de lista incluidas en sold. listConsumesCapacity:
 *    el ajuste de la lista (solo lo trae GET …/guest-list-config); sin él, las
 *    gratis no se cuentan aquí (aunque el backend sí las tenga en ticketsSold).
 * `orders` son los pedidos de ESTE evento.
 */
export function eventSales(ev, orders, { listConsumesCapacity = false } = {}) {
  const { sold, capacity } = eventCapacity(ev);
  const totals = salesTotals(orders);
  return {
    ...totals,
    sold,
    capacity,
    listInCapacity: totals.listPaid + (listConsumesCapacity ? totals.listFree : 0),
  };
}

/** 'free' | 'reduced' según la configuración de la lista (guestList.mode). */
const listModeOf = (gl) => (gl?.mode === 'reduced' ? 'reduced' : 'free');

/**
 * Filas del bloque «Lista de promotores» (ventas):
 *   { key, promoterId, name, code, type: 'free'|'reduced'|'mixed', priceCents,
 *     signedUp, paid, cents, scanned }
 * y la fila total { signedUp, paid, cents, scanned }.
 *  - Promotores y apuntados/escaneados: GET …/promoters/stats (rows).
 *  - Pagados e ingresos: los pedidos de lista del evento, atribuidos por
 *    promoterId (o, si falta, por promoterCode). Un pedido de lista sin ninguno
 *    de los dos va a la fila «Sin promotor».
 *  - Tipo: el de los pedidos del promotor; si no tiene, el de la lista (gl).
 * Sin estadísticas, apuntados = pedidos de lista válidos y escaneados = null.
 */
export function promoterListRows(stats, orders, gl) {
  const rows = [];
  const byId = new Map();
  const byCode = new Map();
  const statRows = Array.isArray(stats?.rows) ? stats.rows : [];
  const hasStats = Array.isArray(stats?.rows);
  const norm = (c) => String(c || '').trim().toUpperCase();

  const addRow = (base) => {
    const row = {
      key: base.key,
      promoterId: base.promoterId || '',
      name: base.name || '',
      code: base.code || '',
      signedUp: base.signedUp ?? null,
      scanned: base.scanned ?? null,
      fromStats: !!base.fromStats,
      paid: 0,
      cents: 0,
      free: 0,
      prices: new Set(),
    };
    rows.push(row);
    if (row.promoterId) byId.set(row.promoterId, row);
    if (row.code) byCode.set(norm(row.code), row);
    return row;
  };

  for (const r of statRows) {
    addRow({
      key: String(r.promoterId || r.code),
      promoterId: String(r.promoterId || ''),
      name: r.name,
      code: r.code,
      signedUp: Number(r.signedUp) || 0,
      scanned: Number(r.scanned) || 0,
      fromStats: true,
    });
  }

  let orphan = null;
  for (const o of Array.isArray(orders) ? orders : []) {
    if (!isListOrder(o) || !isPaid(o)) continue;
    const id = String(o.promoterId || '');
    const code = norm(o.promoterCode);
    let row = (id && byId.get(id)) || (code && byCode.get(code)) || null;
    if (!row && (id || code)) {
      // Promotor que ya no sale en las estadísticas (p. ej. borrado): fila con su código.
      row = addRow({ key: id || code, promoterId: id, code: o.promoterCode || '' });
    }
    if (!row) {
      if (!orphan) orphan = { key: '_none', promoterId: '', name: 'Sin promotor', code: '', signedUp: null, scanned: null, paid: 0, cents: 0, free: 0, prices: new Set() };
      row = orphan;
    }
    const tickets = orderTickets(o);
    if (orderGrossCents(o) > 0) {
      row.paid += tickets;
      row.cents += orderNetCents(o);
      for (const it of itemsOf(o)) if (Number(it?.unitAmount) > 0) row.prices.add(Number(it.unitAmount));
    } else {
      row.free += tickets;
    }
  }
  if (orphan) rows.push(orphan);

  const listMode = listModeOf(gl);
  const listPriceCents = Math.round((Number(gl?.priceEUR) || 0) * 100);
  const out = rows.map((r) => {
    let type = listMode;
    if (r.prices.size && r.free) type = 'mixed';
    else if (r.prices.size) type = 'reduced';
    else if (r.free) type = 'free';
    const prices = [...r.prices].sort((a, b) => a - b);
    const priceCents = type === 'reduced' || type === 'mixed'
      ? prices.length === 1 ? prices[0] : prices.length ? null : listPriceCents || null
      : 0;
    const signedUp = r.fromStats && hasStats ? r.signedUp : r.paid + r.free;
    return {
      key: r.key,
      promoterId: r.promoterId,
      name: r.name,
      code: r.code,
      type,
      priceCents,
      signedUp,
      paid: r.paid,
      cents: r.cents,
      scanned: r.fromStats ? r.scanned : null,
    };
  });

  const total = out.reduce(
    (acc, r) => {
      acc.signedUp += Number(r.signedUp) || 0;
      acc.paid += r.paid;
      acc.cents += r.cents;
      if (r.scanned !== null) acc.scanned += r.scanned;
      return acc;
    },
    { signedUp: 0, paid: 0, cents: 0, scanned: 0 }
  );
  return { rows: out, total, hasScans: hasStats };
}

/** La lista está activa, o lo ha estado (tiene apuntados o pedidos). */
export function listWasActive(gl, stats, orders) {
  if (gl?.enabled === true) return true;
  if ((Number(stats?.totals?.list?.signedUp) || 0) > 0) return true;
  return (Array.isArray(orders) ? orders : []).some(isListOrder);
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
    if (!isPaid(o) || !o?.createdAt || isFreeListOrder(o)) continue; // apuntados gratis: no son ventas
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

/**
 * Bloque «Tandas» de Ventas: las filas de tierRows (solo pedidos que no son de
 * la lista) y, si hay ventas pagadas que no son de ninguna tanda (evento con
 * precio único o tanda borrada), una fila más: «Entrada general» si el evento
 * no tiene tandas, «Otras entradas» si las tiene. Así total.cents es igual a
 * salesTotals(orders).generalCents y Tandas + Lista cuadra con los ingresos.
 * -> { rows, total: { sold, cents } }
 */
export function salesTierRows(ev, orders) {
  const general = (Array.isArray(orders) ? orders : []).filter((o) => !isListOrder(o));
  const rows = tierRows(ev, general);
  const known = new Set(rows.map((r) => r.id).filter(Boolean));
  const rest = { tickets: 0, cents: 0 };
  for (const o of general) {
    if (!isPaid(o)) continue;
    const net = orderNetCents(o);
    const gross = orderGrossCents(o);
    const items = itemsOf(o);
    if (!items.length) {
      if (!o?.tierId || !known.has(String(o.tierId))) {
        rest.tickets += orderTickets(o);
        rest.cents += net;
      }
      continue;
    }
    const ratio = gross > 0 ? net / gross : 0;
    for (const it of items) {
      const key = String(it?.ticketTypeId || o?.tierId || '');
      if (key && known.has(key)) continue;
      rest.tickets += Number(it?.qty) || 0;
      rest.cents += (Number(it?.unitAmount) || 0) * (Number(it?.qty) || 0) * ratio;
    }
  }
  if (rest.tickets > 0 || rest.cents > 0) {
    const noTiers = rows.length === 0;
    rows.push({
      id: '_general',
      name: noTiers ? 'Entrada general' : 'Otras entradas',
      priceEUR: noTiers ? Number(ev?.price) || 0 : null,
      sold: rest.tickets,
      quantity: null,
      cents: Math.round(rest.cents),
      status: null,
    });
  }
  const total = {
    sold: rows.reduce((s, r) => s + r.sold, 0),
    cents: salesTotals(general).generalCents,
  };
  return { rows, total };
}

/**
 * «General × 2» (nombre de la tanda o de la línea del pedido). Pedidos de la
 * lista: «Lista · CÓDIGO × 1», con el nombre del promotor si se conoce
 * («Lista · PAU (Pau García) × 1»).
 */
export function orderLabel(order, promoterName = '') {
  const items = itemsOf(order);
  if (isListOrder(order)) {
    const code = order?.promoterCode || '';
    const base = code ? `Lista · ${code}` : items[0]?.name || 'Lista';
    const name = String(promoterName || '').trim();
    return `${base}${name ? ` (${name})` : ''} × ${orderTickets(order)}`;
  }
  const name = order?.tierName || items[0]?.name || 'Entrada';
  return `${name} × ${orderTickets(order)}`;
}

/** Variación en % entre dos periodos (null si el anterior es 0). */
export function deltaPct(current, previous) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export const centsToEUR = (cents) => (Number(cents) || 0) / 100;

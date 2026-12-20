// lib/promotersApi.js
// Promotores del club, lista de promotores de un evento y sus estadísticas.
// Backend: routes/promoterRoutes.js y routes/guestListRoutes.js.
//
// Todas las llamadas usan el cliente común api() (Bearer + cookies). Las
// funciones devuelven los datos o lanzan un PromotersApiError con el mensaje
// ya traducido al español (err.message), el código del backend (err.code) y
// el estado HTTP (err.status).

import { api, getToken } from '@/lib/apiClient';
import { API_BASE } from '@/lib/apiBase';
import { getMyClub } from '@/lib/clubsApi';

const HEX24 = /^[a-fA-F0-9]{24}$/;

/* ----------------------------- Errores ----------------------------- */

const ERROR_MESSAGES = {
  // Promotores
  invalid_name: 'El nombre es obligatorio (máximo 100 caracteres).',
  invalid_phone: 'El teléfono no es válido. Usa solo números, espacios y el prefijo con +.',
  invalid_code: 'El código debe tener de 3 a 16 letras (A-Z) o números, sin espacios ni acentos.',
  code_taken: 'Ese código ya lo usa otro promotor de tu club. Elige otro.',
  code_locked: 'No se puede cambiar el código: este promotor ya tiene entradas de lista con su código actual.',
  invalid_payout_type: 'Elige cómo se le paga al promotor.',
  invalid_payout_amount: 'El importe no es válido. En porcentaje, debe ir de 0 a 100.',
  invalid_notes: 'Las notas no pueden superar los 1000 caracteres.',
  invalid_active: 'El estado activo/inactivo no es válido.',
  invalid_promoter: 'Los datos del promotor no son válidos.',
  promoter_not_found: 'No se encuentra este promotor en tu club.',
  club_not_found: 'No se encuentra tu club.',
  club_owner_unresolved: 'No se encuentra la cuenta dueña de este club. Contacta con soporte.',

  // Lista del evento
  invalid_enabled: 'El valor de «Activar lista» no es válido.',
  invalid_mode: 'El tipo de lista no es válido.',
  reduced_mode_not_available: 'Las listas con precio reducido todavía no están disponibles.',
  invalid_price: 'El precio de la lista no es válido.',
  invalid_list_price: 'Una lista de precio reducido necesita un precio de al menos 0,50 €.',
  reduced_requires_event_capacity: 'En una lista de precio reducido las plazas siempre cuentan para el aforo del evento. Deja activado «Las plazas de lista cuentan para el aforo».',
  list_mode_locked: 'Ya hay gente apuntada a esta lista: no se puede cambiar entre gratis y de pago. Puedes cambiar el precio.',
  invalid_closes_at: 'La hora límite no es una fecha válida.',
  invalid_entry_until: 'La hora de entrada con lista no es válida.',
  closes_after_event_end: 'La hora límite no puede ser posterior al final del evento.',
  invalid_capacity: 'El cupo total debe ser un número entero (0 = sin límite).',
  invalid_per_promoter_capacity: 'El cupo por promotor debe ser un número entero (0 = sin límite).',
  invalid_consumes_event_capacity: 'El valor de «cuenta para el aforo» no es válido.',
  invalid_promoters: 'Hay un cupo de promotor que no es válido (debe ser un número entero o quedar vacío).',
  duplicate_promoter: 'Un promotor aparece dos veces en la lista.',
  promoter_not_in_club: 'Algún promotor no pertenece a tu club. Recarga la página y vuelve a intentarlo.',
  conflict: 'La lista ha cambiado mientras la editabas. Recarga la página y vuelve a guardar.',

  // Comunes
  invalid_event: 'El evento no es válido.',
  event_not_found: 'No se encuentra este evento en tu club.',
  forbidden: 'No tienes permiso para hacer esto.',
  rate_limited: 'Demasiadas peticiones seguidas. Espera un momento.',
  server_error: 'Ha habido un problema en el servidor. Inténtalo de nuevo en unos minutos.',
};

export class PromotersApiError extends Error {
  constructor(message, { code = '', status = 0, data = null } = {}) {
    super(message);
    this.name = 'PromotersApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

/** Mensaje en español para una respuesta de error del backend ({ error, message }). */
export function describePromotersError(status, data) {
  const body = data && typeof data === 'object' ? data : {};
  const code = String(body.error || '');

  if (code === 'capacity_below_signed_up') {
    const n = Number(body.signedUp);
    return Number.isFinite(n)
      ? `El cupo total no puede ser menor que las personas ya apuntadas (${n}).`
      : 'El cupo total no puede ser menor que las personas ya apuntadas.';
  }
  if (ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (status === 401) return 'Tu sesión ha caducado. Vuelve a iniciar sesión.';
  if (status === 403) return ERROR_MESSAGES.forbidden;
  if (status === 404) return 'No se ha encontrado lo que buscabas.';
  if (status === 429) return ERROR_MESSAGES.rate_limited;
  if (status >= 500) return ERROR_MESSAGES.server_error;
  if (status === 0) return 'No hay conexión con el servidor. Comprueba la red.';
  return body.message || `Error inesperado (HTTP ${status}).`;
}

function toError(status, data) {
  const code = data && typeof data === 'object' ? String(data.error || '') : '';
  return new PromotersApiError(describePromotersError(status, data), { code, status, data });
}

async function call(path, opts) {
  let r;
  try {
    r = await api(path, opts);
  } catch {
    throw toError(0, null);
  }
  if (!r.ok) throw toError(r.status, r.data);
  return r.data;
}

/* ------------------------------ clubId ------------------------------ */
// Mismo método que el dashboard (app/(app)/dashboard/page.jsx) para llamar a
// /api/clubs/:id/orders: GET /api/clubs/mine -> _id del primer club; si no
// hay, el club inferido del primer evento de /api/events/mine (pickEventClubId).
// El backend acepta tanto el _id del documento Club como el del usuario club.

let clubIdPromise = null;

function pickEventClubId(event) {
  const candidates = [event?.clubId, event?.club, event?.owner, event?.createdBy, event?.userId];
  for (const c of candidates) {
    const s = typeof c === 'string' ? c : c && typeof c === 'object' ? String(c._id || c.id || '') : '';
    if (HEX24.test(s)) return s;
  }
  return '';
}

function normalizeEventsPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.events)) return payload.events;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

async function resolveClubId() {
  // La misma petición que ya hace la barra lateral (getMyClub la comparte).
  const shared = await getMyClub();
  if (shared?._id) return String(shared._id);

  const clubs = await api('/api/clubs/mine').catch(() => null);
  if (clubs?.status === 401) throw toError(401, clubs.data);
  const list = clubs?.ok && Array.isArray(clubs.data) ? clubs.data : [];
  const fromClubs = String(list[0]?._id || '');
  if (fromClubs) return fromClubs;

  const events = await api('/api/events/mine').catch(() => null);
  const fromEvents = events?.ok ? pickEventClubId(normalizeEventsPayload(events.data)[0]) : '';
  if (fromEvents) return fromEvents;

  throw new PromotersApiError('No se ha podido identificar tu club. Recarga la página o vuelve a iniciar sesión.', {
    code: 'club_unresolved',
  });
}

/** clubId del club con sesión (se resuelve una vez por carga de página). */
export function getClubId() {
  if (!clubIdPromise) {
    clubIdPromise = resolveClubId().catch((err) => {
      clubIdPromise = null; // que el siguiente intento vuelva a probar
      throw err;
    });
  }
  return clubIdPromise;
}

const enc = encodeURIComponent;

/* ---------------------------- Promotores ---------------------------- */

/** active: true | false | undefined (todos). -> [promoter] */
export async function listPromoters({ active } = {}) {
  const clubId = await getClubId();
  const qs = active === true ? '?active=true' : active === false ? '?active=false' : '';
  const data = await call(`/api/clubs/${enc(clubId)}/promoters${qs}`);
  return Array.isArray(data?.promoters) ? data.promoters : [];
}

/** Busca un promotor del club por id (no hay GET individual). -> promoter | null */
export async function getPromoter(promoterId) {
  const list = await listPromoters();
  return list.find((p) => String(p._id || p.id) === String(promoterId)) || null;
}

export async function createPromoter(fields) {
  const clubId = await getClubId();
  const data = await call(`/api/clubs/${enc(clubId)}/promoters`, {
    method: 'POST',
    body: JSON.stringify(fields),
  });
  return data?.promoter || null;
}

export async function updatePromoter(promoterId, fields) {
  const clubId = await getClubId();
  const data = await call(`/api/clubs/${enc(clubId)}/promoters/${enc(promoterId)}`, {
    method: 'PATCH',
    body: JSON.stringify(fields),
  });
  return data?.promoter || null;
}

export function setPromoterActive(promoterId, active) {
  return updatePromoter(promoterId, { active: !!active });
}

/* -------------------------- Lista del evento -------------------------- */

/** -> { eventId, guestList: {...}, promoters: [...] } */
export function getGuestListConfig(eventId) {
  return call(`/api/events/${enc(eventId)}/guest-list-config`);
}

/** Guarda la configuración. Devuelve la misma forma que getGuestListConfig. */
export function saveGuestListConfig(eventId, payload) {
  return call(`/api/events/${enc(eventId)}/guest-list-config`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/* ---------------------------- Estadísticas ---------------------------- */

/** -> { event, rows: [...], totals: { list, general } } */
export async function getPromoterStats(eventId) {
  const clubId = await getClubId();
  return call(`/api/clubs/${enc(clubId)}/promoters/stats?eventId=${enc(eventId)}`);
}

// Descarga autenticada (mismo patrón que downloadOrdersCsv en lib/clubsApi.js):
// window.open no puede enviar la cabecera Authorization.
export async function downloadPromoterStatsCsv(eventId) {
  const clubId = await getClubId();
  const token = getToken();
  let res;
  try {
    res = await fetch(`${API_BASE}/api/clubs/${enc(clubId)}/promoters/stats.csv?eventId=${enc(eventId)}`, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw toError(0, null);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw toError(res.status, data);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const star = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const plain = disposition.match(/filename="?([^";]+)"?/i);
  const filename = star ? decodeURIComponent(star[1]) : plain ? plain[1] : `lista-promotores-${eventId}.csv`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Margen para que el navegador empiece la descarga antes de liberar el blob.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

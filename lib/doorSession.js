// lib/doorSession.js
// Sesión del equipo de puerta (/puerta/[slug]). Es independiente de la sesión
// del club: otras claves de almacenamiento y nunca lleva al login del panel.
//   - Se guarda en sessionStorage y en localStorage con su caducidad (14 h,
//     la que da el backend en expiresAt). Vale solo para la puerta de ese slug.
//   - Del club se recuerda aparte el nombre y el logo (no son secretos; los da
//     GET /api/door/club/:slug) para enseñarlos en el login aunque esa llamada falle.
export const DOOR_SESSION_KEY = 'nv_door_session';
export const DOOR_TTL_MS = 14 * 60 * 60 * 1000;
const clubKey = (slug) => `nv_door_club:${slug}`;

const stores = () => {
  if (typeof window === 'undefined') return [];
  const out = [];
  try { out.push(window.sessionStorage); } catch {}
  try { out.push(window.localStorage); } catch {}
  return out.filter(Boolean);
};

export const normSlug = (slug) => String(slug || '').trim().toLowerCase();

/** Datos de sesión a partir de la respuesta de POST /api/door/login. */
export function buildDoorSession(slug, data, now = Date.now()) {
  const exp = new Date(data?.expiresAt || '').getTime();
  const maxExp = now + DOOR_TTL_MS;
  return {
    doorSlug: normSlug(slug),
    token: String(data?.token || ''),
    expiresAt: new Date(Number.isFinite(exp) ? Math.min(exp, maxExp) : maxExp).toISOString(),
    staff: { name: String(data?.staff?.name || '') },
    club: { name: String(data?.club?.name || ''), logo: data?.club?.logo || null },
  };
}

/** ¿Sirve esta sesión para esta puerta ahora mismo? */
export function isDoorSessionValid(session, slug, now = Date.now()) {
  if (!session || typeof session !== 'object') return false;
  if (!session.token || typeof session.token !== 'string') return false;
  if (session.doorSlug !== normSlug(slug)) return false;
  const exp = new Date(session.expiresAt || '').getTime();
  return Number.isFinite(exp) && exp > now;
}

export function saveDoorSession(session) {
  const raw = JSON.stringify(session);
  for (const s of stores()) { try { s.setItem(DOOR_SESSION_KEY, raw); } catch {} }
  if (session?.doorSlug) rememberClub(session.doorSlug, session.club);
}

export function clearDoorSession() {
  for (const s of stores()) { try { s.removeItem(DOOR_SESSION_KEY); } catch {} }
}

/** Sesión válida de esta puerta (primero la de la pestaña) o null; si caducó, se borra. */
export function readDoorSession(slug, now = Date.now()) {
  let found = null;
  for (const s of stores()) {
    let v = null;
    try { v = JSON.parse(s.getItem(DOOR_SESSION_KEY) || 'null'); } catch { v = null; }
    if (isDoorSessionValid(v, slug, now)) { found = v; break; }
  }
  if (!found) {
    // Caducada o de otra puerta: no se deja nada a medias.
    for (const s of stores()) {
      let v = null;
      try { v = JSON.parse(s.getItem(DOOR_SESSION_KEY) || 'null'); } catch { v = null; }
      if (v && (v.doorSlug === normSlug(slug) || !isDoorSessionValid(v, v?.doorSlug, now))) {
        try { s.removeItem(DOOR_SESSION_KEY); } catch {}
      }
    }
    return null;
  }
  saveDoorSession(found); // vuelve a estar en las dos (p. ej. pestaña nueva)
  return found;
}

/** Guarda el nombre y el logo del club (de /api/door/club/:slug o del login). */
export function rememberClub(slug, club) {
  if (!club?.name) return;
  try { window.localStorage.setItem(clubKey(normSlug(slug)), JSON.stringify({ name: club.name, logo: club.logo || null })); } catch {}
}

/** Nombre y logo del club recordados en este móvil (o null). */
export function rememberedClub(slug) {
  try {
    const v = JSON.parse(window.localStorage.getItem(clubKey(normSlug(slug))) || 'null');
    return v && typeof v.name === 'string' && v.name ? { name: v.name, logo: v.logo || null } : null;
  } catch {
    return null;
  }
}

/** staffId del token (solo para el contador de este móvil; no se verifica aquí). */
export function staffIdFromToken(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return '';
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof atob === 'function'
      ? atob(b64)
      : Buffer.from(b64, 'base64').toString('utf8');
    return String(JSON.parse(json)?.staffId || '');
  } catch {
    return '';
  }
}

/** Respuesta del login -> mensaje para el portero (nunca dice si existe el usuario). */
export function doorLoginError(status) {
  if (status === 429) return 'Demasiados intentos. Prueba en 15 minutos.';
  if (status === 400 || status === 401 || status === 403 || status === 404) return 'Usuario o PIN incorrectos.';
  return 'No se ha podido entrar. Revisa la conexión y prueba otra vez.';
}

// lib/session.js
// Sesión del club en el navegador: un único sitio con las reglas para saber si
// la sesión vale, borrarla y mandar al login.
//
// - El token se ha guardado históricamente con varias claves; se leen y se
//   borran TODAS.
// - El escáner (/scanner) es público: escanea con la clave del escáner o, con
//   «Abrir puerta», con el token de esta sesión; si caduca allí, NO manda al
//   login (lo avisa la propia página).

export const TOKEN_KEYS = ['nv_token', 'token', 'authToken', 'clubToken'];
export const USER_KEYS = ['nv_user', 'user'];

// Rutas sin sesión de club: login/registro, el escáner (clave propia), la
// administración (clave de admin), el pago público y las páginas a las que
// Stripe devuelve al COMPRADOR de entradas (/purchase/*) y la puerta del equipo
// (/puerta/*, con su propio token de usuario + PIN).
const PUBLIC_PREFIXES = ['/login', '/register', '/scanner', '/admin', '/pay', '/purchase', '/puerta'];

export function isPublicPath(pathname) {
  const p = String(pathname || '/');
  return PUBLIC_PREFIXES.some((pre) => p === pre || p.startsWith(`${pre}/`));
}

function ls() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Token del club (la primera clave que tenga valor). */
export function readToken() {
  const s = ls();
  if (!s) return '';
  for (const k of TOKEN_KEYS) {
    const v = s.getItem(k);
    if (v) return v;
  }
  return '';
}

function readUser() {
  const raw = ls()?.getItem('nv_user');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Borra la sesión del club: todas las claves de token y de usuario. */
export function clearClubSession() {
  const s = ls();
  if (!s) return;
  for (const k of [...TOKEN_KEYS, ...USER_KEYS]) {
    try {
      s.removeItem(k);
    } catch {
      // seguimos con las demás
    }
  }
}

/** exp (ms) de un JWT, o null si el token no es un JWT legible o no trae exp. */
export function jwtExpiresAt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    const exp = Number(payload?.exp);
    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/** true solo si es un JWT con exp ya pasado (un token no-JWT lo decide la API). */
export function isTokenExpired(token, now = Date.now()) {
  const exp = jwtExpiresAt(token);
  return exp !== null && exp <= now;
}

/**
 * Estado de la sesión del club:
 *   'ok' | 'missing' (no hay token o usuario) | 'expired' (JWT caducado) | 'not_club'
 */
export function clubSessionState() {
  const token = readToken();
  const user = readUser();
  if (!token || !user) return 'missing';
  if (isTokenExpired(token)) return 'expired';
  const role = user?.role || user?.type || user?.roles?.[0];
  return role === 'club' ? 'ok' : 'not_club';
}

/**
 * next seguro para volver tras el login: solo rutas internas del portal
 * ("/events/123?x=1"), nunca una URL externa ("//evil.com", "https://…",
 * "/\\evil.com") ni el propio login.
 */
export function safeNextPath(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  const v = raw.trim();
  if (v.length > 2000 || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return '';
  if (/[\u0000-\u001f\u007f]/.test(v)) return '';
  let url;
  try {
    url = new URL(v, 'https://portal.invalid');
  } catch {
    return '';
  }
  if (url.origin !== 'https://portal.invalid') return '';
  if (isPublicPath(url.pathname)) return '';
  return `${url.pathname}${url.search}${url.hash}`;
}

export function loginUrl({ expired = false, next = '' } = {}) {
  const qs = new URLSearchParams();
  if (expired) qs.set('expired', '1');
  const safe = safeNextPath(next);
  if (safe) qs.set('next', safe);
  const s = qs.toString();
  return s ? `/login?${s}` : '/login';
}

// Una sola redirección aunque fallen muchas peticiones a la vez.
let redirecting = false;

export function isRedirectingToLogin() {
  return redirecting;
}

/**
 * Borra la sesión y va al login (una sola vez). expired: muestra el aviso de
 * sesión caducada. Vuelve después a la página actual.
 */
export function redirectToLogin({ expired = false } = {}) {
  if (typeof window === 'undefined' || redirecting) return;
  const { pathname, search, hash } = window.location;
  // Nunca desde el login (evita bucles) ni desde una página sin sesión de club.
  if (isPublicPath(pathname)) return;
  redirecting = true;
  clearClubSession();
  window.location.replace(loginUrl({ expired, next: `${pathname}${search}${hash}` }));
}

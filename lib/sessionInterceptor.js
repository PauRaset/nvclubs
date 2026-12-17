// lib/sessionInterceptor.js
// Interceptor global de fetch para detectar la sesión caducada en TODOS los
// clientes del portal (api(), lib/eventsApi.js, los fetch sueltos de cada
// página…) sin tocarlos uno a uno. Lo monta SessionGuard solo mientras hay una
// página privada en pantalla, y se quita al salir de ella.
//
// Cuenta como sesión no válida, en peticiones a NEXT_PUBLIC_API_BASE:
//   - cualquier 401;
//   - un 403 con { message: 'Token no válido' | 'Token inválido' } y sin campo
//     "error" (lo que responden authenticateToken / clubRoutes del backend con
//     un token caducado o falso). Un 403 de permisos ({ error: 'forbidden' },
//     "No tienes permiso…") NO cuenta.
// Nunca cuenta: el login, el registro, el escáner (/api/checkin*, cabecera
// x-scanner-key), la puerta del equipo (/api/door/*) ni la administración
// (cabecera x-admin-key).
import { API_BASE } from '@/lib/apiBase';
import { isPublicPath, redirectToLogin } from '@/lib/session';

const INVALID_TOKEN_MESSAGES = new Set(['Token no válido', 'Token inválido']);

const EXCLUDED_PATHS = [
  /^\/api\/auth\/login(\/|$)/,
  /^\/api\/registration(\/|$)/,
  /^\/api\/checkin(\/|$)/,
  /^\/api\/door(\/|$)/,
];

const EXCLUDED_HEADERS = ['x-scanner-key', 'x-admin-key'];

function requestUrl(input) {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input?.url || '';
}

function hasExcludedHeader(input, init) {
  const sources = [init?.headers, typeof input === 'object' && input && 'headers' in input ? input.headers : null];
  for (const h of sources) {
    if (!h) continue;
    try {
      const headers = h instanceof Headers ? h : new Headers(h);
      if (EXCLUDED_HEADERS.some((name) => headers.has(name))) return true;
    } catch {
      // cabeceras ilegibles: no decidimos nada con ellas
    }
  }
  return false;
}

/** ¿Es una petición de la sesión del club a nuestra API? */
function isClubApiRequest(input, init) {
  const url = requestUrl(input);
  if (!url.startsWith(`${API_BASE}/`)) return false;
  const path = url.slice(API_BASE.length).split(/[?#]/)[0];
  if (EXCLUDED_PATHS.some((re) => re.test(path))) return false;
  return !hasExcludedHeader(input, init);
}

async function isInvalidSessionResponse(res) {
  if (res.status === 401) return true;
  if (res.status !== 403) return false;
  try {
    const body = await res.clone().json();
    return !!body && typeof body === 'object' && !body.error && INVALID_TOKEN_MESSAGES.has(String(body.message || ''));
  } catch {
    return false;
  }
}

let installs = 0;
let originalFetch = null;
let patchedFetch = null;

/** Instala el interceptor. Devuelve la función para quitarlo. */
export function installSessionInterceptor() {
  if (typeof window === 'undefined') return () => {};
  installs += 1;
  if (installs === 1) {
    originalFetch = window.fetch;
    const base = originalFetch;
    patchedFetch = async function nvSessionFetch(input, init) {
      const res = await base.call(window, input, init);
      try {
        if (
          !isPublicPath(window.location.pathname) && // nunca en /scanner, /login…
          isClubApiRequest(input, init) &&
          (await isInvalidSessionResponse(res))
        ) {
          redirectToLogin({ expired: true });
        }
      } catch {
        // el interceptor nunca rompe una petición
      }
      return res;
    };
    window.fetch = patchedFetch;
  }

  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    installs -= 1;
    if (installs === 0) {
      // Solo restauramos si nadie ha vuelto a parchear fetch encima.
      if (window.fetch === patchedFetch) window.fetch = originalFetch;
      originalFetch = null;
      patchedFetch = null;
    }
  };
}

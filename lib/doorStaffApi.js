// lib/doorStaffApi.js
// Equipo de puerta del club (backend: routes/doorStaffRoutes.js, con la sesión del club).
//   GET    /api/clubs/:id/door-staff                    -> { ok, staff: [...] }
//   POST   /api/clubs/:id/door-staff { name, username?, pin? } -> { ok, staff, pin? }
//   PATCH  /api/clubs/:id/door-staff/:staffId { name?, active? } -> { ok, staff }
//   POST   /api/clubs/:id/door-staff/:staffId/reset-pin -> { ok, staff, pin }
//   DELETE /api/clubs/:id/door-staff/:staffId           -> { ok, deleted }
//   GET    /api/clubs/:id/door-link                     -> { doorSlug, url }
// El PIN en claro solo llega UNA vez (al generarlo): no se guarda en ningún sitio.
import { API_BASE } from '@/lib/apiBase';
import { getToken } from '@/lib/apiClient';

const authHeaders = () => {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

// Mensajes del backend (ya en castellano) o uno genérico; nunca «HTTP 500» en bruto.
const FRIENDLY = {
  staff_not_found: 'Esta persona ya no está en tu equipo. Recarga la lista.',
  username_taken: 'Ese usuario ya existe en tu club. Elige otro.',
  server_error: 'Ha fallado el servidor. Prueba otra vez en un momento.',
};

export function doorErrorMessage(status, body) {
  if (body?.message) return String(body.message);
  if (body?.error && FRIENDLY[body.error]) return FRIENDLY[body.error];
  if (status === 401 || status === 403) return 'No tienes permiso para gestionar el equipo de puerta.';
  if (status === 404) return 'No se ha encontrado.';
  return 'No se ha podido completar. Revisa la conexión y prueba otra vez.';
}

async function call(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}/api/clubs/${path}`, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: { ...authHeaders(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error('Sin conexión. Revisa internet y prueba otra vez.');
    err.status = 0;
    throw err;
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(doorErrorMessage(res.status, data));
    err.status = res.status;
    err.code = data?.error || '';
    throw err;
  }
  return data || {};
}

const enc = encodeURIComponent;

export async function listDoorStaff(clubId) {
  const d = await call(`${enc(clubId)}/door-staff`);
  return Array.isArray(d.staff) ? d.staff : [];
}

/** Alta. username y pin vacíos no se envían (el backend los genera). */
export function serializeNewStaff({ name, username, pin }) {
  const out = { name: String(name || '').trim() };
  const u = String(username || '').trim().toLowerCase();
  const p = String(pin || '').trim();
  if (u) out.username = u;
  if (p) out.pin = p;
  return out;
}

export async function createDoorStaff(clubId, form) {
  return call(`${enc(clubId)}/door-staff`, { method: 'POST', body: serializeNewStaff(form) });
}

export async function setDoorStaffActive(clubId, staffId, active) {
  const d = await call(`${enc(clubId)}/door-staff/${enc(staffId)}`, { method: 'PATCH', body: { active: Boolean(active) } });
  return d.staff;
}

export async function resetDoorStaffPin(clubId, staffId) {
  return call(`${enc(clubId)}/door-staff/${enc(staffId)}/reset-pin`, { method: 'POST' });
}

export async function deleteDoorStaff(clubId, staffId) {
  return call(`${enc(clubId)}/door-staff/${enc(staffId)}`, { method: 'DELETE' });
}

export async function getDoorLink(clubId) {
  return call(`${enc(clubId)}/door-link`);
}

// Mismas reglas que el backend, para avisar antes de enviar.
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,31}$/;
export const PIN_RE = /^\d{6}$/;
export const NAME_MAX = 60;

export function validateNewStaff({ name, username, pin }) {
  const errors = {};
  const n = String(name || '').trim();
  if (!n) errors.name = 'Escribe el nombre.';
  else if (n.length > NAME_MAX) errors.name = `Máximo ${NAME_MAX} caracteres.`;
  const u = String(username || '').trim().toLowerCase();
  if (u && !USERNAME_RE.test(u)) errors.username = 'De 2 a 32 caracteres: letras, números, punto, guion o guion bajo.';
  const p = String(pin || '').trim();
  if (p && !PIN_RE.test(p)) errors.pin = 'El PIN debe tener 6 cifras.';
  return errors;
}

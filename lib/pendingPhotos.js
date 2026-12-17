// lib/pendingPhotos.js
// Fotos pendientes de revisar de todos los eventos del club:
//   GET /api/clubs/:id/photos/pending-count -> { pending, byEvent: [{ eventId, pending }] }
// UNA petición por carga de página: la comparten el menú (globo en «Fotos») e
// Inicio («N fotos esperan revisión»). Al aprobar, rechazar o borrar una foto
// pendiente, la moderación resta 1 para que el globo no se quede atrasado.
import { api } from '@/lib/apiClient';

let promise = null;
let promiseClub = '';
let current = null; // número conocido o null
const listeners = new Set();

function emit() {
  listeners.forEach((fn) => fn(current));
}

/** Número de fotos pendientes (o null si no se ha podido saber). */
export function getPendingPhotos(clubId) {
  const id = String(clubId || '');
  if (!id) return Promise.resolve(null);
  if (!promise || promiseClub !== id) {
    promiseClub = id;
    promise = api(`/api/clubs/${encodeURIComponent(id)}/photos/pending-count`)
      .then((r) => {
        const n = Number(r?.data?.pending);
        return r.ok && Number.isFinite(n) && n >= 0 ? n : null;
      })
      .catch(() => null)
      .then((n) => {
        if (n === null) promise = null; // se reintenta en la próxima carga
        current = n;
        emit();
        return n;
      });
  }
  return promise;
}

/** Último número conocido (null si aún no se sabe). */
export const pendingPhotosNow = () => current;

export function subscribePendingPhotos(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Tras revisar fotos pendientes: resta (delta negativo) sin volver a pedir. */
export function adjustPendingPhotos(delta) {
  if (current === null) return;
  current = Math.max(0, current + delta);
  if (promise) promise = Promise.resolve(current);
  emit();
}

/** «99+» a partir de 100, para que el globo no se ensanche. */
export const badgeText = (n) => (n > 99 ? '99+' : String(n));

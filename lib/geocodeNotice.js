// lib/geocodeNotice.js
// Aviso del mapa al guardar un evento (POST /api/events y PUT /api/events/:id):
//   - geocode: "not_found"  -> la dirección no se ha encontrado; el evento no sale
//     en el mapa de la app (o, al editar, conserva el punto de antes).
//   - geoPrecision: "city"  -> se ha ubicado solo con la ciudad (centro).
// Si todo va bien el backend no añade nada y no hay aviso.

export const STREET_HINT = 'Solo la calle y el número (p. ej. Passeig Marítim 8)';

export const GEOCODE_NOT_FOUND_TEXT =
  'No hemos encontrado esta dirección en el mapa. Revisa la calle y la ciudad: el evento no aparecerá en el mapa de la app hasta que se encuentre';

export const GEOCODE_CITY_TEXT = 'Ubicado de forma aproximada (centro de la ciudad)';

/** Respuesta del guardado -> { tone: 'warn' | 'info', text } o null. */
export function geocodeNotice(saved) {
  if (!saved || typeof saved !== 'object') return null;
  if (saved.geocode === 'not_found') return { tone: 'warn', text: GEOCODE_NOT_FOUND_TEXT };
  if (saved.geoPrecision === 'city') return { tone: 'info', text: GEOCODE_CITY_TEXT };
  return null;
}

// Al crear, el portal pasa a la ficha del evento: el aviso se guarda un momento
// para enseñarlo junto a la dirección cuando se abra su pestaña Datos.
const key = (id) => `nv_geocode_notice:${id}`;

export function stashGeocodeNotice(id, notice) {
  if (!id || !notice || typeof window === 'undefined') return;
  try { window.sessionStorage.setItem(key(id), JSON.stringify(notice)); } catch {}
}

export function takeGeocodeNotice(id) {
  if (!id || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(key(id));
    window.sessionStorage.removeItem(key(id));
    const n = raw ? JSON.parse(raw) : null;
    return n && (n.tone === 'warn' || n.tone === 'info') && typeof n.text === 'string' ? n : null;
  } catch {
    return null;
  }
}

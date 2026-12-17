// Último estado conocido de cada promotor, en sessionStorage, para que su ficha
// no tenga que descargar la lista entera de promotores (el backend no tiene
// GET /promoters/:id). La lista y el alta lo guardan; la ficha lo lee y solo
// pide la lista si no lo encuentra (enlace abierto directamente o recarga).
import { getPromoter } from '@/lib/promotersApi';

const KEY = (id) => `nv_promoter_${id}`;
const idOf = (p) => String(p?._id || p?.id || '');

export function rememberPromoter(p) {
  const id = idOf(p);
  if (!id || typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(KEY(id), JSON.stringify(p));
  } catch {
    /* sin almacenamiento: la ficha pedirá la lista */
  }
}

export function rememberPromoters(list) {
  for (const p of list || []) rememberPromoter(p);
}

export function cachedPromoter(id) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(KEY(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** El promotor guardado o, si no está, el de la lista del club. */
export async function loadPromoter(id) {
  const cached = cachedPromoter(id);
  if (cached) return cached;
  const p = await getPromoter(id);
  if (p) rememberPromoter(p);
  return p;
}

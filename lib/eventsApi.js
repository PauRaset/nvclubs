// lib/eventsApi.js
import { api, getToken } from '@/lib/apiClient';
import { API_BASE } from '@/lib/apiBase';

const BASE = API_BASE;

// 🔁 Ajusta estos paths si en tu backend son distintos
export const ENDPOINTS = {
  list:   '/api/events/mine',
  create: '/api/events',
  byId:   (id) => `/api/events/${id}`,
  image:  (id) => `/api/events/${id}/image`, // subir imagen (multipart)
  photos: (id) => `/api/events/${id}/photos`,
  photo:  (id, photoId) => `/api/events/${id}/photos/${photoId}`,
};

function buildAuthHeaders(extra = {}) {
  const token = getToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

// --- CRUD ---

export async function fetchEvents() {
  const res = await fetch(`${BASE}${ENDPOINTS.list}`, {
    method: 'GET',
    headers: buildAuthHeaders(),
    credentials: 'include',
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

export async function fetchEvent(id) {
  const res = await fetch(`${BASE}${ENDPOINTS.byId(id)}`, {
    method: 'GET',
    headers: buildAuthHeaders(),
    credentials: 'include',
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

export async function createEvent(payload) {
  const res = await fetch(`${BASE}${ENDPOINTS.create}`, {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    credentials: 'include',
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

export async function updateEvent(id, payload) {
  const res = await fetch(`${BASE}${ENDPOINTS.byId(id)}`, {
    method: 'PUT',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    credentials: 'include',
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

export async function deleteEvent(id) {
  const res = await fetch(`${BASE}${ENDPOINTS.byId(id)}`, {
    method: 'DELETE',
    headers: buildAuthHeaders(),
    credentials: 'include',
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

// --- Imagen (multipart) ---
// Si tu backend espera el archivo en otro campo que no sea "image", cámbialo aquí.

export async function fetchEventPhotos(id) {
  const res = await fetch(`${BASE}${ENDPOINTS.photos(id)}`, {
    method: 'GET',
    headers: buildAuthHeaders(),
    credentials: 'include',
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

export async function uploadEventImage(id, file) {
  const form = new FormData();
  form.append('image', file);

  const res = await fetch(`${BASE}${ENDPOINTS.image(id)}`, {
    method: 'POST',
    headers: buildAuthHeaders(),
    body: form,
    credentials: 'include'
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

// DELETE /api/events/:id/photos/:pid? — el backend busca por photoId (en la ruta)
// o, en fotos antiguas sin photoId, por url (?url=). No se usa idx: la galería
// solo lista las aprobadas, así que su posición no coincide con la del backend.
export async function deleteEventPhoto(id, { photoId, url } = {}) {
  const path = photoId
    ? ENDPOINTS.photo(id, encodeURIComponent(photoId))
    : `${ENDPOINTS.photos(id)}?url=${encodeURIComponent(url || '')}`;
  const res = await fetch(`${BASE}${path}`, {
    method: 'DELETE',
    headers: buildAuthHeaders(),
    credentials: 'include',
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

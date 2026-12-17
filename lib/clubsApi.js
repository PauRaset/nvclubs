// lib/clubsApi.js
import { API_BASE } from '@/lib/apiBase';
import { getToken } from '@/lib/apiClient';
const BASE = API_BASE;

// Las rutas /api/clubs/* exigen el token del club; las cookies solas no bastan.
const authHeaders = () => {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

async function json(res) {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    // Si el backend manda { message } en JSON, ese mensaje (no el JSON en bruto).
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch {}
    const err = new Error(body?.message || text || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = body?.error || '';
    throw err;
  }
  return res.json();
}

export async function getStripeStatus(clubId) {
  const res = await fetch(`${BASE}/api/clubs/${clubId}/stripe/status`, {
    credentials: 'include',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
  });
  return json(res);
}

// Club de la sesión (GET /api/clubs/mine → array; el primero). Una sola petición
// por carga de página: la comparten la barra lateral y quien la pida después.
let myClubPromise = null;
export function getMyClub() {
  if (!myClubPromise) {
    myClubPromise = fetch(`${BASE}/api/clubs/mine`, {
      credentials: 'include',
      headers: { ...authHeaders() },
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => (Array.isArray(data) ? data[0] : data) || null)
      .catch(() => null)
      .then((club) => {
        if (!club) myClubPromise = null; // se reintenta en la próxima carga
        return club;
      });
  }
  return myClubPromise;
}

export function clubDisplayName(club) {
  return club?.entityName || club?.clubName || club?.name || club?.username || '';
}

// Estado de la cuenta de Stripe a partir de GET /stripe/status:
//   'none'       sin cuenta (connected:false)
//   'incomplete' hay cuenta, pero Stripe aún no deja cobrar o pagar (alta a medias)
//   'ready'      charges_enabled y payouts_enabled
// El backend responde connected:true en cuanto existe la cuenta, aunque esté a medias.
export function stripeAccountState(status) {
  if (!status?.connected) return 'none';
  return status.charges_enabled === true && status.payouts_enabled === true ? 'ready' : 'incomplete';
}

export async function startOnboarding(clubId) {
  const res = await fetch(`${BASE}/api/clubs/${clubId}/stripe/onboarding`, {
    method: 'POST',
    credentials: 'include',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
  });
  return json(res); // { url, accountId }
}

// Enlace de un solo uso al panel Express de Stripe (cobros, pagos y transferencias).
export async function getStripeLoginLink(clubId) {
  const res = await fetch(`${BASE}/api/clubs/${clubId}/stripe/login-link`, {
    method: 'POST',
    credentials: 'include',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
  });
  return json(res); // { url }
}

export async function getOrders(clubId, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE}/api/clubs/${clubId}/orders${qs ? `?${qs}` : ''}`, {
    credentials: 'include',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
  });
  return json(res); // {count,totalCents,totalTickets,orders}
}

// Descarga autenticada: window.open no puede enviar la cabecera Authorization.
// params: { eventId?, from?, to?, status? }. Nunca se pide includeEmail: el CSV
// sale con la columna buyer_email vacía (y nunca lleva teléfono).
export async function downloadOrdersCsv(clubId, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE}/api/clubs/${clubId}/orders.csv${qs ? `?${qs}` : ''}`, {
    credentials: 'include',
    headers: authHeaders(),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `HTTP ${res.status}`);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  const filename = match ? decodeURIComponent(match[1]) : `pedidos-${clubId}.csv`;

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

export async function regenerateScannerKey(clubId) {
  const res = await fetch(`${BASE}/api/clubs/${clubId}/scanner-key/regenerate`, {
    method: 'POST',
    credentials: 'include',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
  });
  return json(res); // { ok, scannerApiKey }
}

'use client';
// Datos de ventas de un evento para Resumen y Entradas:
//  - pedidos del club (GET /api/clubs/:id/orders; el backend no filtra por
//    evento, se filtran aquí),
//  - estadísticas de la lista por promotor (GET …/promoters/stats?eventId=),
//  - configuración de la lista (GET /api/events/:id/guest-list-config): modo,
//    precio y si cuenta para el aforo (la ficha pública no lo trae).
// Sin lista o sin permiso (403/404), stats y config quedan en null.
import { useCallback, useEffect, useState } from 'react';
import { getOrders } from '@/lib/clubsApi';
import { getClubId, getGuestListConfig, getPromoterStats } from '@/lib/promotersApi';
import { ordersForEvent, ordersList } from '@/lib/eventMetrics';

const optional = (p) => p.catch((err) => {
  if (err?.status === 403 || err?.status === 404) return null;
  throw err;
});

export async function loadEventSales(id) {
  const clubId = await getClubId();
  const [ordersData, stats, config] = await Promise.all([
    getOrders(clubId),
    optional(getPromoterStats(id)),
    optional(getGuestListConfig(id)),
  ]);
  return { orders: ordersForEvent(ordersList(ordersData), id), stats, guestList: config?.guestList || null };
}

export default function useEventSales(id) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const load = useCallback(async () => {
    if (!id) return;
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    try {
      setState({ status: 'ok', data: await loadEventSales(id), error: '' });
    } catch (e) {
      setState({ status: 'error', data: null, error: e?.message || 'No se han podido cargar las ventas.' });
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

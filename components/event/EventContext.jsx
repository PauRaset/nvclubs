'use client';
// Evento de la ficha (/events/[id]/*): se carga una vez en el layout y lo
// comparten la cabecera y todas las pestañas. reload() lo vuelve a pedir
// (p. ej. tras guardar en Datos, para refrescar título, fecha y portada).
// canEdit: GET /api/events/:id no lo trae; sale de /api/events/mine (null
// mientras se pide; si falla o el evento no está, true: decide el backend).
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchEvent, fetchEvents } from '@/lib/eventsApi';
import { canEditEvent } from '@/lib/eventMetrics';

const EventCtx = createContext(null);

export function EventProvider({ id, children }) {
  const [state, setState] = useState({ status: 'loading', event: null, error: '' });
  const [canEdit, setCanEdit] = useState(null);

  useEffect(() => {
    if (!id) return undefined;
    let cancelled = false;
    setCanEdit(null);
    fetchEvents()
      .then((r) => {
        const list = Array.isArray(r?.data) ? r.data : Array.isArray(r?.data?.events) ? r.data.events : [];
        const mine = r?.ok ? list.find((e) => String(e?._id || e?.id) === String(id)) : null;
        if (!cancelled) setCanEdit(mine ? canEditEvent(mine) : true);
      })
      .catch(() => { if (!cancelled) setCanEdit(true); });
    return () => { cancelled = true; };
  }, [id]);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!id) return;
    if (!quiet) setState((s) => ({ ...s, status: s.event ? s.status : 'loading', error: '' }));
    try {
      const r = await fetchEvent(id);
      if (!r.ok) {
        const message = r.status === 404 ? 'Este evento no existe o se ha eliminado.' : r.data?.message || `No se ha podido cargar el evento (HTTP ${r.status}).`;
        setState((s) => (s.event && quiet ? s : { status: 'error', event: null, error: message }));
        return;
      }
      setState({ status: 'ok', event: r.data, error: '' });
    } catch {
      setState((s) => (s.event && quiet ? s : { status: 'error', event: null, error: 'No se ha podido cargar el evento. Revisa tu conexión.' }));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const reload = useCallback(() => load({ quiet: true }), [load]);
  const retry = useCallback(() => load(), [load]);

  return (
    <EventCtx.Provider value={{ id: String(id || ''), ...state, canEdit, reload, retry }}>
      {children}
    </EventCtx.Provider>
  );
}

/** { id, status: 'loading'|'ok'|'error', event, error, canEdit: null|boolean, reload, retry } */
export function useEventDetail() {
  const ctx = useContext(EventCtx);
  if (!ctx) throw new Error('useEventDetail debe usarse dentro de EventProvider');
  return ctx;
}

'use client';
// Evento de la ficha (/events/[id]/*): se carga una vez en el layout y lo
// comparten la cabecera y todas las pestañas. reload() lo vuelve a pedir
// (p. ej. tras guardar en Datos, para refrescar título, fecha y portada).
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchEvent } from '@/lib/eventsApi';

const EventCtx = createContext(null);

export function EventProvider({ id, children }) {
  const [state, setState] = useState({ status: 'loading', event: null, error: '' });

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
    <EventCtx.Provider value={{ id: String(id || ''), ...state, reload, retry }}>
      {children}
    </EventCtx.Provider>
  );
}

/** { id, status: 'loading'|'ok'|'error', event, error, reload, retry } */
export function useEventDetail() {
  const ctx = useContext(EventCtx);
  if (!ctx) throw new Error('useEventDetail debe usarse dentro de EventProvider');
  return ctx;
}

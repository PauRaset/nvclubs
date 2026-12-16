'use client';
// Fotos: la misma moderación que la pestaña Fotos de la ficha del evento
// (components/event/EventPhotosModeration), para todos los eventos del club o
// para uno elegido en el selector.
import { useEffect, useMemo, useState } from 'react';
import RequireClub from '@/components/RequireClub';
import EventPhotosModeration from '@/components/event/EventPhotosModeration';
import { API_BASE } from '@/lib/apiBase';
import { apiJson } from '@/components/event/apiJson';
import { eventId, eventPhase, eventStartMs } from '@/lib/eventMetrics';
import { Card, EmptyState, ErrorState, PageHeader, Select, Skeleton } from '@/components/ui';

/** Próximos y en curso primero (el más cercano antes); después los pasados, del más reciente. */
function sortEvents(list) {
  const rank = (ev) => (eventPhase(ev) === 'past' ? 1 : eventPhase(ev) === 'nodate' ? 2 : 0);
  return [...list].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r) return r;
    const da = eventStartMs(a) || 0;
    const db = eventStartMs(b) || 0;
    return rank(a) === 1 ? db - da : da - db;
  });
}

export default function ContentPage() {
  const [state, setState] = useState({ status: 'loading', events: [], error: '' });
  const [selected, setSelected] = useState('all');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    apiJson(`${API_BASE}/api/events/mine`)
      .then((data) => { if (!cancelled) setState({ status: 'ok', events: sortEvents(Array.isArray(data) ? data : []), error: '' }); })
      .catch((e) => { if (!cancelled) setState({ status: 'error', events: [], error: e?.message || 'No se pudieron cargar los eventos del club.' }); });
    return () => { cancelled = true; };
  }, [tick]);

  const options = useMemo(
    () => state.events.map((ev) => ({ id: String(eventId(ev)), title: ev.title || 'Evento sin título' })).filter((o) => o.id),
    [state.events],
  );
  const targets = useMemo(
    () => (selected === 'all' ? options : options.filter((o) => o.id === selected)),
    [options, selected],
  );

  return (
    <RequireClub>
      <PageHeader title="Fotos" />

      {state.status === 'loading' && <Card><Skeleton lines={4} /></Card>}

      {state.status === 'error' && (
        <Card><ErrorState message={state.error} onRetry={() => setTick((t) => t + 1)} /></Card>
      )}

      {state.status === 'ok' && options.length === 0 && (
        <Card>
          <EmptyState title="Aún no tienes eventos" description="Las fotos que suban los asistentes a tus eventos aparecerán aquí para que las revises." />
        </Card>
      )}

      {state.status === 'ok' && options.length > 0 && (
        <>
          <div className="nv-photos-picker">
            <Select label="Evento" value={selected} onChange={(e) => setSelected(e.target.value)}>
              <option value="all">Todos mis eventos</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </Select>
          </div>
          <EventPhotosModeration events={targets} title={selected === 'all' ? 'Fotos de todos tus eventos' : 'Fotos del evento'} />
        </>
      )}
    </RequireClub>
  );
}

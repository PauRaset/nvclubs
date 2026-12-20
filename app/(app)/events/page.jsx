'use client';
// Eventos: filtros (Próximos · Pasados · Borradores/Sin fecha · Todos), buscador
// y una fila por evento con miniatura, fecha, estado, vendidas/aforo e ingresos.
// La fila lleva a la ficha; «Eliminar» está en el menú ⋯ y pide confirmación.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import RequireClub from '@/components/RequireClub';
import { fetchEvents, deleteEvent } from '@/lib/eventsApi';
import { getMyClub, getOrders } from '@/lib/clubsApi';
import { toast, confirmDialog } from '@/components/Toast';
import { formatEUR } from '@/lib/price';
import {
  canEditEvent,
  eventId,
  eventImage,
  eventPhase,
  eventStartMs,
  eventSales,
  formatEventDateRange,
  saleStatus,
  ordersList,
  ordersForEvent,
  upcomingEvents,
} from '@/lib/eventMetrics';
import { Badge, Button, EmptyState, ErrorState, Menu, PageHeader, ProgressBar, Skeleton, Tabs } from '@/components/ui';

const FILTERS = [
  { value: 'upcoming', label: 'Próximos' },
  { value: 'past', label: 'Pasados' },
  { value: 'draft', label: 'Borradores / Sin fecha' },
  { value: 'all', label: 'Todos' },
];

const EMPTY_TEXT = {
  upcoming: { title: 'No tienes eventos próximos', description: 'Crea uno para empezar a vender entradas.' },
  past: { title: 'Aún no hay eventos pasados', description: 'Aquí verás los eventos cuando terminen.' },
  draft: { title: 'No hay borradores ni eventos sin fecha', description: 'Todos tus eventos tienen fecha y están publicados.' },
  all: { title: 'Todavía no has creado ningún evento', description: 'Crea tu primer evento: tardas un par de minutos.' },
};

const isDraft = (ev) => ev?.isPublished === false || eventPhase(ev) === 'nodate';
const eur = (cents) => formatEUR((Number(cents) || 0) / 100);

function matchesFilter(ev, filter) {
  if (filter === 'all') return true;
  if (filter === 'draft') return isDraft(ev);
  if (isDraft(ev)) return false;
  const phase = eventPhase(ev);
  return filter === 'past' ? phase === 'past' : phase === 'live' || phase === 'upcoming';
}

/** Próximos: el más cercano primero. Pasados: el más reciente primero. Todos: próximos y después pasados. */
function sortFor(list, filter) {
  if (filter === 'past') return [...list].sort((a, b) => (eventStartMs(b) || 0) - (eventStartMs(a) || 0));
  if (filter === 'upcoming' || filter === 'draft') return upcomingEvents(list).concat(list.filter((ev) => eventPhase(ev) === 'past'));
  const next = upcomingEvents(list);
  const past = list.filter((ev) => eventPhase(ev) === 'past').sort((a, b) => (eventStartMs(b) || 0) - (eventStartMs(a) || 0));
  return next.concat(past);
}

function Thumb({ ev }) {
  const src = eventImage(ev);
  return (
    <div className="nv-cover nv-evrow-thumb" aria-hidden="true">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" />
      ) : (
        <div className="nv-cover-empty nv-evrow-thumb-empty">{(ev?.title || 'E').slice(0, 1)}</div>
      )}
    </div>
  );
}

function EventRow({ ev, orders, ordersOk, deleting, onDelete }) {
  const id = eventId(ev);
  // Mismo cálculo que Inicio y la ficha: aforo (tandas + lista) e ingresos (tandas + lista pagada).
  const { sold, capacity, cents } = eventSales(ev, ordersForEvent(orders, id));
  const status = saleStatus(ev);
  return (
    <li className={`nv-evrow${deleting ? ' is-busy' : ''}`}>
      <Thumb ev={ev} />
      <div className="nv-evrow-main">
        <Link href={`/events/${id}`} className="nv-evrow-link">
          <span className="nv-evrow-title">{ev.title || 'Evento sin título'}</span>
        </Link>
        {eventPhase(ev) !== 'nodate' && <span className="nv-evrow-date">{formatEventDateRange(ev)}</span>}
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <div className="nv-evrow-sales">
        {capacity ? (
          <ProgressBar label="Vendidas" value={sold} max={capacity} valueText={`${sold} / ${capacity}`} />
        ) : (
          <div className="nv-evrow-stat"><span className="nv-muted">Vendidas</span><strong>{sold}</strong></div>
        )}
      </div>
      <div className="nv-evrow-stat nv-evrow-money">
        <span className="nv-muted">Ingresos</span>
        <strong>{ordersOk ? eur(cents) : '—'}</strong>
      </div>
      <div className="nv-evrow-menu">
        <Menu
          label={`Más acciones de «${ev.title || 'evento'}»`}
          items={[
            { label: 'Ver ficha', onSelect: () => { window.location.assign(`/events/${id}`); } },
            // canEdit false (lo creó otra cuenta): solo se puede ver.
            ...(canEditEvent(ev) ? [
              { label: 'Editar datos', onSelect: () => { window.location.assign(`/events/${id}/datos`); } },
              { label: deleting ? 'Eliminando…' : 'Eliminar', danger: true, disabled: deleting, onSelect: () => onDelete(ev) },
            ] : []),
          ]}
        />
      </div>
    </li>
  );
}

function ListSkeleton() {
  return (
    <ul className="nv-evlist" aria-busy="true" aria-label="Cargando eventos">
      {[0, 1, 2].map((i) => (
        <li key={i} className="nv-evrow">
          <Skeleton radius={10} style={{ aspectRatio: '16 / 9' }} height="auto" />
          <div className="nv-evrow-main"><Skeleton width="60%" height={18} /><Skeleton width="40%" /></div>
          <div className="nv-evrow-sales"><Skeleton height={8} /></div>
          <div className="nv-evrow-money"><Skeleton width={60} /></div>
        </li>
      ))}
    </ul>
  );
}

export default function EventsListPage() {
  const [state, setState] = useState({ status: 'loading', events: [], error: '' });
  const [orders, setOrders] = useState({ ok: false, list: [] });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('upcoming');
  const [deletingId, setDeletingId] = useState('');

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.events.length ? 'ok' : 'loading', error: '' }));
    const [r, club] = await Promise.all([fetchEvents(), getMyClub().catch(() => null)]);
    if (!r.ok) {
      setState({ status: 'error', events: [], error: r.data?.message || `No se han podido cargar tus eventos (HTTP ${r.status}).` });
      return;
    }
    setState({ status: 'ok', events: Array.isArray(r.data) ? r.data : [], error: '' });
    // Ingresos: con los pedidos del club (si fallan, la lista se ve igual, sin ingresos).
    const clubId = String(club?._id || '');
    if (!clubId) return;
    try {
      setOrders({ ok: true, list: ordersList(await getOrders(clubId)) });
    } catch {
      setOrders({ ok: false, list: [] });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function onDelete(ev) {
    if (!canEditEvent(ev)) return;
    const id = eventId(ev);
    const ok = await confirmDialog({
      title: '¿Eliminar este evento?',
      message: `«${ev.title || 'Evento sin título'}» dejará de estar disponible. Esta acción no se puede deshacer.`,
      confirmText: 'Eliminar',
      cancelText: 'Cancelar',
      danger: true,
    });
    if (!ok) return;
    setDeletingId(id);
    const r = await deleteEvent(id);
    if (!r.ok) {
      setDeletingId('');
      toast.error(r.data?.message || `No se pudo eliminar (HTTP ${r.status})`);
      return;
    }
    await load();
    setDeletingId('');
    toast.success('Evento eliminado correctamente.');
  }

  const counts = useMemo(() => {
    const c = { upcoming: 0, past: 0, draft: 0, all: 0 };
    for (const ev of state.events) for (const f of FILTERS) if (matchesFilter(ev, f.value)) c[f.value] += 1;
    return c;
  }, [state.events]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = state.events.filter((ev) => {
      if (!matchesFilter(ev, filter)) return false;
      if (!term) return true;
      return `${ev?.title || ''} ${ev?.city || ''}`.toLowerCase().includes(term);
    });
    return sortFor(list, filter);
  }, [state.events, filter, query]);

  const empty = EMPTY_TEXT[filter];

  return (
    <RequireClub>
      <PageHeader title="Eventos" actions={<Button href="/events/new">Crear evento</Button>} />

      <div className="nv-evtools">
        <Tabs
          label="Filtrar eventos"
          value={filter}
          onChange={setFilter}
          items={FILTERS.map((f) => ({ value: f.value, label: state.status === 'ok' ? `${f.label} (${counts[f.value]})` : f.label }))}
        />
        <div className="nv-evsearch">
          <label htmlFor="ev-search" className="nv-visually-hidden">Buscar eventos</label>
          <input
            id="ev-search"
            className="nv-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o ciudad"
          />
        </div>
      </div>

      {state.status === 'loading' && <ListSkeleton />}

      {state.status === 'error' && (
        <div className="nv-card"><ErrorState message={state.error} onRetry={load} /></div>
      )}

      {state.status === 'ok' && visible.length === 0 && (
        <div className="nv-card">
          {query.trim() ? (
            <EmptyState title="Ningún evento coincide con la búsqueda" description="Prueba con otro nombre o ciudad." action={<Button variant="secondary" onClick={() => setQuery('')}>Borrar búsqueda</Button>} />
          ) : (
            <EmptyState title={empty.title} description={empty.description} action={filter !== 'past' ? <Button href="/events/new">Crear evento</Button> : null} />
          )}
        </div>
      )}

      {state.status === 'ok' && visible.length > 0 && (
        <ul className="nv-evlist" aria-label="Eventos">
          {visible.map((ev) => (
            <EventRow
              key={eventId(ev)}
              ev={ev}
              orders={orders.list}
              ordersOk={orders.ok}
              deleting={deletingId === eventId(ev)}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </RequireClub>
  );
}

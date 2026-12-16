'use client';
// Inicio del club: próximo evento, avisos pendientes, últimos 30 días y próximos eventos.
//
// Carga (una vez por visita): /api/clubs/mine (compartida con la barra lateral) y
// /api/events/mine en paralelo; con el id del club, en paralelo, los pedidos,
// el estado de Stripe y las fotos pendientes del evento destacado (una petición).

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { fetchEvents } from '@/lib/eventsApi';
import { api } from '@/lib/apiClient';
import { getMyClub, clubDisplayName, getOrders, getStripeStatus, stripeAccountState } from '@/lib/clubsApi';
import { formatEUR } from '@/lib/price';
import {
  accessTypeLabel,
  centsToEUR,
  deltaPct,
  eventSales,
  eventId,
  eventImage,
  featuredEvent,
  featuredLabel,
  formatEventDate,
  hasLocation,
  minAgeLabel,
  ordersBetween,
  ordersForEvent,
  ordersList,
  saleStatus,
  salesTotals,
  upcomingEvents,
} from '@/lib/eventMetrics';
import { toast } from '@/components/Toast';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Kpi,
  PageHeader,
  ProgressBar,
  Skeleton,
  Table,
} from '@/components/ui';

export const dynamic = 'force-dynamic';

const DAY = 864e5;
const todayFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const intFmt = (n) => (Number(n) || 0).toLocaleString('es-ES');
const eur = (cents) => formatEUR(Math.round(Number(cents) || 0) / 100);

function normalizeEventsPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.events)) return payload.events;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

// Igual que antes: si /clubs/mine no devuelve club, se deduce del primer evento.
function inferClubFromEvents(events) {
  const first = events[0];
  if (!first) return null;
  const raw = first.clubId || first.club || first.owner || first.createdBy || first.userId || '';
  const id = typeof raw === 'object' ? String(raw?._id || raw?.id || '') : String(raw || '');
  if (!id) return null;
  const name = first.clubName || first.entityName || first.organizerName || '';
  return { _id: id, entityName: name };
}

async function countPendingPhotos(id) {
  const r = await api(`/api/events/${encodeURIComponent(id)}/photos/moderation?status=pending`);
  if (!r.ok) return null;
  return Array.isArray(r.data?.photos) ? r.data.photos.length : null;
}

async function loadDashboard(clubIdFromQuery) {
  const [club, eventsRes] = await Promise.all([getMyClub(), fetchEvents()]);
  if (!eventsRes.ok) {
    throw new Error(eventsRes.data?.message || `No se han podido cargar tus eventos (HTTP ${eventsRes.status}).`);
  }
  const events = normalizeEventsPayload(eventsRes.data);
  const inferred = club ? null : inferClubFromEvents(events);
  const clubId = clubIdFromQuery || String(club?._id || '') || inferred?._id || '';
  if (!clubId) throw new Error('No se ha podido identificar tu club. Recarga la página o vuelve a iniciar sesión.');

  const featured = featuredEvent(events);
  const [ordersData, stripeStatus, pendingPhotos] = await Promise.all([
    getOrders(clubId),
    getStripeStatus(clubId).catch(() => null),
    featured ? countPendingPhotos(eventId(featured)).catch(() => null) : Promise.resolve(null),
  ]);

  return {
    clubId,
    clubName: clubDisplayName(club || inferred) || 'tu club',
    events,
    orders: ordersList(ordersData),
    stripeStatus,
    pendingPhotos,
  };
}

/* ------------------------------ Próximo evento ------------------------------ */

function Cover({ ev }) {
  const src = eventImage(ev);
  return (
    <div className="nv-cover" aria-hidden="true">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" />
      ) : (
        <div className="nv-cover-empty">{ev?.title || 'Evento'}</div>
      )}
    </div>
  );
}

function FeaturedEvent({ ev, orders }) {
  const id = eventId(ev);
  // Mismo cálculo que Eventos y la ficha: aforo (tandas + lista) e ingresos (tandas + lista pagada).
  const sales = eventSales(ev, ordersForEvent(orders, id));
  const { sold, capacity } = sales;
  const live = featuredLabel(ev) === 'Ahora';
  const meta = [formatEventDate(ev), minAgeLabel(ev), accessTypeLabel(ev)].filter(Boolean).join(' · ');

  return (
    <Card padding="none" className="nv-feature" aria-labelledby="nv-feature-title">
      <Cover ev={ev} />
      <div className="nv-feature-body">
        <div>
          <Badge tone={live ? 'success' : 'info'}>{featuredLabel(ev)}</Badge>
          <h2 id="nv-feature-title" className="nv-feature-title">{ev.title || 'Evento sin título'}</h2>
          <p className="nv-small nv-muted" style={{ margin: 0 }}>{meta}</p>
        </div>

        {capacity ? (
          <ProgressBar label="Aforo" value={sold} max={capacity} valueText={`${intFmt(sold)} / ${intFmt(capacity)}`} />
        ) : (
          <div className="nv-feature-stat">
            <span className="nv-muted">Vendidas</span>
            <strong>{intFmt(sold)}</strong>
          </div>
        )}

        <div className="nv-feature-stat">
          <span className="nv-muted">Ingresos de este evento</span>
          <strong>{eur(sales.cents)}</strong>
        </div>

        <div className="nv-row" style={{ gap: 8 }}>
          {/* El escáner preselecciona este evento (?event=); si no está en su lista, se elige allí. */}
          <Button href={`/scanner?event=${encodeURIComponent(id)}`}>Abrir puerta</Button>
          <Button variant="secondary" href={`/events/${id}`}>Ver evento</Button>
        </div>
      </div>
    </Card>
  );
}

/* --------------------------------- Pendiente --------------------------------- */

function buildTodos({ stripeStatus, featured, pendingPhotos }) {
  const todos = [];
  if (stripeStatus && stripeAccountState(stripeStatus) === 'incomplete') {
    todos.push({ key: 'stripe', text: 'Completa tu alta en Stripe para cobrar', href: '/settings?seccion=cobros', cta: 'Ir a Club y ajustes' });
  }
  if (featured) {
    const id = eventId(featured);
    const title = featured.title || 'tu próximo evento';
    if (!eventImage(featured)) {
      todos.push({ key: 'cover', text: `«${title}» no tiene portada`, href: `/events/${id}/datos`, cta: 'Añadir portada' });
    }
    if (!hasLocation(featured)) {
      todos.push({ key: 'place', text: `«${title}» no tiene ubicación`, href: `/events/${id}/datos`, cta: 'Añadir ubicación' });
    }
    if (pendingPhotos > 0) {
      todos.push({
        key: 'photos',
        text: pendingPhotos === 1 ? `1 foto pendiente de revisar en «${title}»` : `${pendingPhotos} fotos pendientes de revisar en «${title}»`,
        href: `/events/${id}/fotos`,
        cta: 'Revisar',
      });
    }
  }
  return todos;
}

function Todos({ todos }) {
  return (
    <Card title="Pendiente">
      {todos.length === 0 ? (
        <p className="nv-small nv-muted" style={{ margin: 0 }}>Todo al día.</p>
      ) : (
        <ul className="nv-todo-list">
          {todos.map((t) => (
            <li key={t.key}>
              <span className="nv-todo-dot" aria-hidden="true" />
              <span className="nv-todo-text">{t.text}</span>
              <Link href={t.href} className="nv-todo-link">{t.cta} →</Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------ Últimos 30 días ------------------------------ */

function deltaText(cur, prev) {
  const d = deltaPct(cur, prev);
  if (d === null) return undefined;
  return `${d > 0 ? '+' : ''}${d} % que los 30 días anteriores`;
}

function Last30({ orders }) {
  const now = Date.now();
  const cur = salesTotals(ordersBetween(orders, now - 30 * DAY, now + 60e3));
  const prev = salesTotals(ordersBetween(orders, now - 60 * DAY, now - 30 * DAY));
  return (
    <section aria-labelledby="nv-last30">
      <div className="nv-section-head">
        <h2 id="nv-last30" className="nv-section-title">Últimos 30 días</h2>
        <span className="nv-small nv-muted">Solo pedidos pagados</span>
      </div>
      <div className="nv-kpi-grid nv-kpi-grid-3">
        <Kpi label="Ingresos netos" value={eur(cur.cents)} detail={deltaText(cur.cents, prev.cents)} />
        <Kpi label="Entradas vendidas" value={intFmt(cur.tickets)} detail={deltaText(cur.tickets, prev.tickets)} />
        <Kpi label="Pedidos" value={intFmt(cur.orders)} detail={deltaText(cur.orders, prev.orders)} />
      </div>
    </section>
  );
}

/* ------------------------------ Próximos eventos ------------------------------ */

function UpcomingTable({ events, orders }) {
  const rows = upcomingEvents(events).slice(0, 5);
  const columns = [
    {
      key: 'title',
      label: 'Evento',
      align: 'wrap',
      render: (ev) => (
        <Link href={`/events/${eventId(ev)}`} className="nv-link-strong">{ev.title || 'Evento sin título'}</Link>
      ),
    },
    { key: 'date', label: 'Fecha', render: (ev) => formatEventDate(ev) },
    {
      key: 'sold',
      label: 'Vendidas',
      render: (ev) => {
        const { sold, capacity } = eventSales(ev, ordersForEvent(orders, eventId(ev)));
        if (!capacity) return <span className="nv-num">{intFmt(sold)}</span>;
        return (
          <div className="nv-cell-progress">
            <ProgressBar value={sold} max={capacity} showValue={false} ariaLabel={`Vendidas de ${ev.title || 'evento'}`} />
            <span className="nv-num">{intFmt(sold)}/{intFmt(capacity)}</span>
          </div>
        );
      },
    },
    {
      key: 'revenue',
      label: 'Ingresos',
      align: 'num',
      render: (ev) => eur(eventSales(ev, ordersForEvent(orders, eventId(ev))).cents),
    },
    {
      key: 'status',
      label: 'Estado',
      render: (ev) => {
        const s = saleStatus(ev);
        return <Badge tone={s.tone}>{s.label}</Badge>;
      },
    },
  ];
  return (
    <Card
      title="Próximos eventos"
      padding="none"
      actions={<Button variant="ghost" size="sm" href="/events">Ver todos</Button>}
    >
      <Table columns={columns} rows={rows} rowKey={(ev) => eventId(ev)} caption="Próximos eventos" empty="No tienes eventos próximos." />
    </Card>
  );
}

/* --------------------------------- Esqueleto --------------------------------- */

function DashboardSkeleton() {
  return (
    <div className="nv-dash" aria-busy="true" aria-label="Cargando el panel">
      <div className="nv-card nv-card-flush nv-feature">
        <Skeleton height="100%" radius={0} style={{ aspectRatio: '16 / 9' }} />
        <div className="nv-feature-body">
          <Skeleton width={120} height={22} />
          <Skeleton width="70%" height={26} />
          <Skeleton width="50%" />
          <Skeleton height={8} />
          <Skeleton width="40%" height={20} />
        </div>
      </div>
      <div className="nv-card"><Skeleton lines={2} /></div>
      <div className="nv-kpi-grid nv-kpi-grid-3">
        {[0, 1, 2].map((i) => <Kpi key={i} label=" " loading />)}
      </div>
      <div className="nv-card"><Skeleton lines={5} height={18} /></div>
    </div>
  );
}

/* ----------------------------------- Página ----------------------------------- */

function DashboardInner() {
  const sp = useSearchParams();
  const clubIdFromQuery = sp.get('club') || '';
  // Stripe devuelve aquí tras el alta: ?onboarding=return (terminado o no) o =refresh (enlace caducado).
  const onboardingParam = sp.get('onboarding') || '';
  const onboardingToastShown = useRef(false);

  const [state, setState] = useState({ status: 'loading', data: null, error: '' });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    try {
      const data = await loadDashboard(clubIdFromQuery);
      setState({ status: 'ok', data, error: '' });
    } catch (e) {
      console.error('[dashboard] error de carga:', e);
      setState({ status: 'error', data: null, error: e?.message || 'No se ha podido cargar el panel.' });
    }
  }, [clubIdFromQuery]);

  useEffect(() => { load(); }, [load]);

  const data = state.data;
  const status = data?.stripeStatus || null;

  // Vuelta del alta de Stripe: un aviso con el resultado y se quita ?onboarding de la URL.
  useEffect(() => {
    if (!onboardingParam || onboardingToastShown.current) return;
    if (onboardingParam === 'return' && state.status === 'loading') return; // esperar al estado de la cuenta
    onboardingToastShown.current = true;

    if (onboardingParam === 'refresh') {
      toast.error('El enlace de Stripe ha caducado. Vuelve a pulsar «Completar en Stripe» en Ajustes.', { duration: 8000 });
    } else if (stripeAccountState(status) === 'ready') {
      toast.success('Stripe conectado: ya puedes cobrar tus entradas.', { duration: 6000 });
    } else {
      toast.error('El alta en Stripe aún no está completa. Termínala con «Completar en Stripe» en Ajustes.', { duration: 8000 });
    }

    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('onboarding');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    } catch {}
  }, [onboardingParam, status, state.status]);

  const featured = useMemo(() => (data ? featuredEvent(data.events) : null), [data]);
  const todos = useMemo(
    () => (data ? buildTodos({ stripeStatus: data.stripeStatus, featured, pendingPhotos: data.pendingPhotos }) : []),
    [data, featured]
  );

  const today = todayFmt.format(new Date());

  return (
    <>
      <PageHeader
        eyebrow={today.charAt(0).toUpperCase() + today.slice(1)}
        title={data ? `Hola, ${data.clubName}` : 'Hola'}
        actions={<Button href="/events/new">Crear evento</Button>}
      />

      {state.status === 'loading' && !data && <DashboardSkeleton />}

      {state.status === 'error' && (
        <div className="nv-card">
          <ErrorState message={state.error} onRetry={load} />
        </div>
      )}

      {data && (
        <div className="nv-dash">
          {featured ? (
            <FeaturedEvent ev={featured} orders={data.orders} />
          ) : (
            <div className="nv-card">
              <EmptyState
                title="No tienes eventos próximos"
                description="Crea un evento para empezar a vender entradas."
                action={<Button href="/events/new">Crear evento</Button>}
              />
            </div>
          )}

          <Todos todos={todos} />
          <Last30 orders={data.orders} />
          <UpcomingTable events={data.events} orders={data.orders} />
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardInner />
    </Suspense>
  );
}

'use client';
// Pestaña Resumen de la ficha del evento.
//
// Datos: el evento (ya cargado por el layout), los pedidos del club
// (GET /api/clubs/:id/orders; el backend no filtra por evento, así que se
// filtran aquí por eventId) y las estadísticas de la lista de promotores
// (GET /api/clubs/:id/promoters/stats?eventId=…: apuntados por promotor).
// Nunca se muestran el email ni el teléfono de los compradores.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useEventDetail } from '@/components/event/EventContext';
import { getOrders } from '@/lib/clubsApi';
import { getClubId, getPromoterStats } from '@/lib/promotersApi';
import { formatEUR } from '@/lib/price';
import {
  attendeesCount,
  dailySales,
  eventCapacity,
  orderGrossCents,
  orderLabel,
  orderNetCents,
  ordersForEvent,
  ordersList,
  salesTotals,
  tierRows,
  timeAgo,
} from '@/lib/eventMetrics';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Kpi,
  ProgressBar,
  Skeleton,
  Table,
} from '@/components/ui';

const intFmt = (n) => (Number(n) || 0).toLocaleString('es-ES');
const eur = (cents) => formatEUR(Math.round(Number(cents) || 0) / 100);
const dayFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric' });
const dayLongFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const plural = (n, one, many) => `${intFmt(n)} ${n === 1 ? one : many}`;

async function loadSummary(id) {
  const clubId = await getClubId();
  const [ordersData, stats] = await Promise.all([
    getOrders(clubId),
    // Sin lista o sin permiso (403/404): simplemente no hay datos de promotores.
    getPromoterStats(id).catch((err) => {
      if (err?.status === 403 || err?.status === 404) return null;
      throw err;
    }),
  ]);
  return { orders: ordersForEvent(ordersList(ordersData), id), stats };
}

/* ---------------------------------- Bloques ---------------------------------- */

function SalesChart({ orders }) {
  const days = useMemo(() => dailySales(orders, 14), [orders]);
  const max = Math.max(1, ...days.map((d) => d.tickets));
  const total = days.reduce((s, d) => s + d.tickets, 0);
  return (
    <Card title="Ventas por día" subtitle={`Entradas pagadas en los últimos 14 días: ${intFmt(total)}`}>
      <div className="nv-bars" role="img" aria-label={`Entradas vendidas por día en los últimos 14 días. Total: ${total}.`}>
        {days.map((d) => (
          <div
            key={d.key}
            className={`nv-bar${d.isToday ? ' is-today' : ''}${d.tickets > 0 ? ' has-value' : ''}`}
            title={`${dayLongFmt.format(d.date)}: ${plural(d.tickets, 'entrada', 'entradas')} · ${eur(d.cents)}`}
          >
            <div className="nv-bar-fill" style={{ height: `${(d.tickets / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="nv-bars-axis" aria-hidden="true">
        {days.map((d) => <span key={d.key}>{d.isToday ? 'Hoy' : dayFmt.format(d.date)}</span>)}
      </div>
    </Card>
  );
}

function TiersTable({ event, orders }) {
  const rows = tierRows(event, orders);
  if (!rows.length) {
    const { sold, capacity } = eventCapacity(event);
    return (
      <Card title="Entradas por tanda">
        <p className="nv-small nv-muted" style={{ margin: 0 }}>
          {event?.accessType === 'free_open'
            ? 'Entrada libre: este evento no vende entradas.'
            : `Este evento no tiene tandas. ${capacity ? `Vendidas: ${intFmt(sold)} de ${intFmt(capacity)}.` : `Vendidas: ${intFmt(sold)}.`}`}
        </p>
      </Card>
    );
  }
  const columns = [
    { key: 'name', label: 'Tanda', align: 'wrap', render: (r) => <strong>{r.name}</strong> },
    { key: 'price', label: 'Precio', align: 'num', render: (r) => (r.priceEUR > 0 ? formatEUR(r.priceEUR) : 'Gratis') },
    {
      key: 'sold',
      label: 'Vendidas',
      render: (r) =>
        r.quantity ? (
          <div className="nv-cell-progress">
            <ProgressBar value={r.sold} max={r.quantity} showValue={false} ariaLabel={`Vendidas de ${r.name}`} />
            <span className="nv-num">{intFmt(r.sold)}/{intFmt(r.quantity)}</span>
          </div>
        ) : (
          <span className="nv-num">{intFmt(r.sold)} <span className="nv-muted">(sin límite)</span></span>
        ),
    },
    { key: 'cents', label: 'Ingresos', align: 'num', render: (r) => eur(r.cents) },
    { key: 'status', label: 'Estado', render: (r) => <Badge tone={r.status.tone}>{r.status.label}</Badge> },
  ];
  return (
    <Card title="Entradas por tanda" padding="none">
      <Table columns={columns} rows={rows} rowKey={(r) => r.id} caption="Entradas por tanda" />
    </Card>
  );
}

function TopPromoters({ id, stats }) {
  const top = (Array.isArray(stats?.rows) ? stats.rows : [])
    .filter((r) => Number(r.signedUp) > 0)
    .sort((a, b) => b.signedUp - a.signedUp)
    .slice(0, 3);
  return (
    <Card
      title="Promotores"
      actions={<Button variant="ghost" size="sm" href={`/events/${id}/lista`}>Ver lista</Button>}
    >
      {top.length === 0 ? (
        <p className="nv-small nv-muted" style={{ margin: 0 }}>Todavía no hay nadie apuntado por promotores.</p>
      ) : (
        <ul className="nv-mini-list">
          {top.map((r) => (
            <li key={r.promoterId || r.code}>
              <span className="nv-mini-main">
                <strong>{r.name}</strong>
                <span className="nv-mini-sub nv-mono">{r.code}</span>
              </span>
              <span className="nv-mini-value">{plural(Number(r.signedUp) || 0, 'apuntado', 'apuntados')}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// Pedidos que se enseñan: pagados y reembolsados (no los pendientes, caducados o fallidos).
const SHOWN_STATUSES = new Set(['paid', 'refunded']);

function LatestOrders({ orders }) {
  const latest = orders
    .filter((o) => SHOWN_STATUSES.has(o?.status))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, 5);
  return (
    <Card title="Últimos pedidos">
      {latest.length === 0 ? (
        <p className="nv-small nv-muted" style={{ margin: 0 }}>Aún no hay pedidos.</p>
      ) : (
        <ul className="nv-mini-list">
          {latest.map((o) => {
            const refunded = o.status === 'refunded';
            const partial = !refunded && Number(o.refundedCents) > 0;
            return (
              <li key={o._id} className={refunded ? 'is-refunded' : undefined}>
                <span className="nv-mini-main">
                  <strong>{orderLabel(o)}</strong>
                  <span className="nv-mini-sub">
                    {timeAgo(o.createdAt)}
                    {refunded && ' · Reembolsado'}
                    {partial && ' · Reembolso parcial'}
                  </span>
                </span>
                <span className="nv-mini-value">
                  {refunded ? <s>{eur(orderGrossCents(o))}</s> : eur(orderNetCents(o))}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function SummarySkeleton() {
  return (
    <div className="nv-summary" aria-busy="true" aria-label="Cargando el resumen">
      <div className="nv-kpi-grid">
        {[0, 1, 2, 3].map((i) => <Kpi key={i} label=" " loading />)}
      </div>
      <div className="nv-summary-cols">
        <div className="nv-summary-main">
          <div className="nv-card"><Skeleton height={140} /></div>
          <div className="nv-card"><Skeleton lines={4} height={18} /></div>
        </div>
        <div className="nv-summary-side">
          <div className="nv-card"><Skeleton lines={3} /></div>
          <div className="nv-card"><Skeleton lines={5} /></div>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------- Página ----------------------------------- */

export default function EventSummaryTab() {
  const { id, event } = useEventDetail();
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });

  const load = useCallback(async () => {
    if (!id) return;
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    try {
      setState({ status: 'ok', data: await loadSummary(id), error: '' });
    } catch (e) {
      setState({ status: 'error', data: null, error: e?.message || 'No se han podido cargar las ventas.' });
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (!event || (state.status === 'loading' && !state.data)) return <SummarySkeleton />;

  if (state.status === 'error') {
    return (
      <div className="nv-card">
        <ErrorState message={state.error} onRetry={load} />
      </div>
    );
  }

  const { orders, stats } = state.data;
  const totals = salesTotals(orders);
  const { sold, capacity } = eventCapacity(event);
  const listEnabled = event?.guestList?.enabled === true;
  const signedUp = Number(stats?.totals?.list?.signedUp) || 0;
  const hasSales = orders.some((o) => SHOWN_STATUSES.has(o?.status));

  return (
    <div className="nv-summary">
      <div className="nv-kpi-grid">
        <Kpi
          label="Ingresos para el club"
          value={eur(totals.cents)}
          detail={`${plural(totals.tickets, 'entrada', 'entradas')} · ${plural(totals.orders, 'pedido', 'pedidos')}`}
        />
        <div className="nv-kpi">
          <div className="nv-kpi-label">Aforo</div>
          <div className="nv-kpi-value">
            {intFmt(sold)}
            {capacity ? <span className="nv-muted" style={{ fontSize: 'var(--nv-fs-md)', fontWeight: 600 }}> / {intFmt(capacity)}</span> : null}
          </div>
          {capacity ? (
            <div style={{ marginTop: 10 }}>
              <ProgressBar value={sold} max={capacity} showValue={false} ariaLabel="Aforo vendido" />
            </div>
          ) : (
            <div className="nv-kpi-help">Sin límite de aforo</div>
          )}
        </div>
        <Kpi
          label="En lista"
          value={intFmt(signedUp)}
          detail={stats ? (listEnabled ? 'Apuntados por promotores' : 'La lista no está activada') : 'Sin datos de la lista'}
        />
        <Kpi label="Marcados como Voy" value={intFmt(attendeesCount(event))} detail="En la app" />
      </div>

      <div className="nv-summary-cols">
        <div className="nv-summary-main">
          {hasSales ? (
            <SalesChart orders={orders} />
          ) : (
            <div className="nv-card">
              <EmptyState
                title="Aún no hay ventas"
                description="Cuando alguien compre una entrada, verás aquí las ventas por día."
              />
            </div>
          )}
          <TiersTable event={event} orders={orders} />
        </div>
        <aside className="nv-summary-side" aria-label="Promotores y pedidos">
          <TopPromoters id={id} stats={stats} />
          <LatestOrders orders={orders} />
        </aside>
      </div>
    </div>
  );
}

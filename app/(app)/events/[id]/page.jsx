'use client';
// Pestaña Resumen de la ficha del evento.
//
// Datos (components/event/useEventSales): el evento (ya cargado por el layout),
// los pedidos del evento (/orders?eventId=), las estadísticas de la lista por
// promotor y la configuración de la lista. Además, los check-ins del evento
// (GET /api/clubs/:id/checkins/summary en los días del evento; si falla, la
// pantalla sale sin ellos). Cálculos en lib/eventMetrics.js y lib/checkins.js.
// Nunca se muestran el email ni el teléfono de los compradores; el CSV se pide
// sin includeEmail.
import { useEffect, useMemo, useState } from 'react';
import { useEventDetail } from '@/components/event/EventContext';
import useEventSales from '@/components/event/useEventSales';
import PromoterListSales from '@/components/event/PromoterListSales';
import { formatEUR } from '@/lib/price';
import { downloadOrdersCsv } from '@/lib/clubsApi';
import { attendancePct, eventCheckins, eventRange, getCheckinsSummary, staffRows } from '@/lib/checkins';
import { toast } from '@/components/Toast';
import {
  attendeesCount,
  dailySales,
  eventSales,
  isFreeListOrder,
  listWasActive,
  orderGrossCents,
  orderLabel,
  orderNetCents,
  salesTierRows,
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

function TiersBlock({ event, orders }) {
  const { rows, total } = salesTierRows(event, orders);
  if (!rows.length) {
    return (
      <p className="nv-small nv-muted" style={{ margin: 0 }}>
        {event?.accessType === 'free_open' ? 'Entrada libre: este evento no vende entradas.' : 'Aún no hay entradas vendidas.'}
      </p>
    );
  }
  const columns = [
    { key: 'name', label: 'Tanda', align: 'wrap', render: (r) => <strong>{r.name}</strong> },
    { key: 'price', label: 'Precio', align: 'num', render: (r) => (r.priceEUR === null ? '—' : r.priceEUR > 0 ? formatEUR(r.priceEUR) : 'Gratis') },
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
          <span className="nv-num">{intFmt(r.sold)}{r.status ? <span className="nv-muted"> (sin límite)</span> : null}</span>
        ),
    },
    { key: 'cents', label: 'Ingresos', align: 'num', render: (r) => eur(r.cents) },
    { key: 'status', label: 'Estado', render: (r) => (r.status ? <Badge tone={r.status.tone}>{r.status.label}</Badge> : null) },
  ];
  const footer = {
    name: <strong>Total tandas</strong>,
    sold: <strong className="nv-num">{intFmt(total.sold)}</strong>,
    cents: <strong>{eur(total.cents)}</strong>,
  };
  return (
    <>
      <div className="nv-only-desktop">
        <Table columns={columns} rows={rows} rowKey={(r) => r.id} footer={footer} caption="Ventas por tanda" />
      </div>
      {/* Móvil: una fila apilada por tanda, con los ingresos siempre a la vista */}
      <ul className="nv-only-mobile nv-sales-list" aria-label="Ventas por tanda">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="nv-sales-list-main">
              <strong>{r.name}{r.status && r.status.label !== 'A la venta' ? <span className="nv-muted"> · {r.status.label}</span> : null}</strong>
              <span className="nv-small nv-muted">
                {r.priceEUR === null ? '' : `${r.priceEUR > 0 ? formatEUR(r.priceEUR) : 'Gratis'} · `}
                {r.quantity ? `${intFmt(r.sold)} de ${intFmt(r.quantity)} vendidas` : `${intFmt(r.sold)} vendidas`}
              </span>
              {r.quantity ? <ProgressBar value={r.sold} max={r.quantity} showValue={false} ariaLabel={`Vendidas de ${r.name}`} /> : null}
            </span>
            <span className="nv-sales-list-value">{eur(r.cents)}</span>
          </li>
        ))}
        <li className="is-total">
          <span className="nv-sales-list-main">
            <strong>Total tandas</strong>
            <span className="nv-small nv-muted">{intFmt(total.sold)} vendidas</span>
          </span>
          <span className="nv-sales-list-value">{eur(total.cents)}</span>
        </li>
      </ul>
    </>
  );
}

function SalesCard({ event, sales }) {
  const { orders, stats, guestList } = sales;
  const showList = listWasActive(guestList || event?.guestList, stats, orders);
  return (
    <Card title="Ventas" padding="none">
      <section className="nv-sales-block" aria-labelledby="ventas-tandas">
        <h3 id="ventas-tandas" className="nv-sales-block-title">Tandas</h3>
        <TiersBlock event={event} orders={orders} />
      </section>
      {showList && (
        <section className="nv-sales-block" aria-labelledby="ventas-lista">
          <h3 id="ventas-lista" className="nv-sales-block-title">Lista de promotores</h3>
          <PromoterListSales stats={stats} orders={orders} guestList={guestList || event?.guestList} />
        </section>
      )}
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

// Check-ins del evento: { status: 'loading'|'ok'|'error', checkins, byStaff }.
function useEventCheckins(clubId, id, event) {
  const [state, setState] = useState({ status: 'loading', checkins: 0, byStaff: [] });
  const from = event ? eventRange(event).from : '';
  const to = event ? eventRange(event).to : '';
  useEffect(() => {
    if (!clubId || !id) return undefined;
    let cancelled = false;
    setState((s) => ({ ...s, status: 'loading' }));
    getCheckinsSummary(clubId, { from, to }).then((summary) => {
      if (cancelled) return;
      if (!summary) { setState({ status: 'error', checkins: 0, byStaff: [] }); return; }
      const ev = eventCheckins(summary, id);
      setState({ status: 'ok', checkins: ev.checkins, byStaff: ev.byStaff });
    });
    return () => { cancelled = true; };
  }, [clubId, id, from, to]);
  return state;
}

function DoorCard({ id, door }) {
  const rows = staffRows(door.byStaff);
  return (
    <Card
      title="Puerta"
      subtitle={door.status === 'ok' && door.checkins > 0 ? `${plural(door.checkins, 'check-in', 'check-ins')} por persona` : undefined}
      actions={<Button variant="ghost" size="sm" href={`/scanner?event=${encodeURIComponent(id)}`}>Abrir puerta</Button>}
    >
      {door.status === 'loading' ? (
        <Skeleton lines={2} />
      ) : door.status === 'error' ? (
        <p className="nv-small nv-muted" style={{ margin: 0 }}>No se han podido cargar los check-ins.</p>
      ) : rows.length === 0 ? (
        <p className="nv-small nv-muted" style={{ margin: 0 }}>Aún no ha entrado nadie.</p>
      ) : (
        <ul className="nv-mini-list" aria-label="Check-ins por persona">
          {rows.map((r) => (
            <li key={r.key}>
              <span className="nv-mini-main">
                <strong>{r.label}</strong>
                {r.type === 'key' && <span className="nv-mini-sub">Escáner con la clave del club</span>}
                {r.type === 'club' && <span className="nv-mini-sub">«Abrir puerta» desde el panel</span>}
              </span>
              <span className="nv-mini-value">{intFmt(r.checkins)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// Pedidos que se enseñan: pagados y reembolsados (no los pendientes, caducados o fallidos).
const SHOWN_STATUSES = new Set(['paid', 'refunded']);

// CSV de los pedidos de este evento (?eventId=), sin email ni teléfono.
function CsvButton({ clubId, id }) {
  const [busy, setBusy] = useState(false);
  async function onClick() {
    setBusy(true);
    try {
      await downloadOrdersCsv(clubId, { eventId: id });
    } catch (e) {
      toast.error(e?.message || 'No se ha podido descargar el CSV.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="ghost" size="sm" onClick={onClick} loading={busy} disabled={!clubId}>
      Descargar CSV
    </Button>
  );
}

function LatestOrders({ orders, stats, clubId, id }) {
  const names = new Map((Array.isArray(stats?.rows) ? stats.rows : []).map((r) => [String(r.promoterId), r.name]));
  const latest = orders
    .filter((o) => SHOWN_STATUSES.has(o?.status))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, 5);
  return (
    <Card title="Últimos pedidos" actions={orders.length > 0 ? <CsvButton clubId={clubId} id={id} /> : undefined}>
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
                  <strong>{orderLabel(o, names.get(String(o.promoterId || '')))}</strong>
                  <span className="nv-mini-sub">
                    {timeAgo(o.createdAt)}
                    {refunded && ' · Reembolsado'}
                    {partial && ' · Reembolso parcial'}
                  </span>
                </span>
                <span className="nv-mini-value">
                  {refunded ? <s>{eur(orderGrossCents(o))}</s> : isFreeListOrder(o) ? 'Gratis' : eur(orderNetCents(o))}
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
      <div className="nv-kpi-grid nv-kpi-grid-5">
        {[0, 1, 2, 3, 4].map((i) => <Kpi key={i} label=" " loading />)}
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
  const sales = useEventSales(id);
  const door = useEventCheckins(sales.data?.clubId, id, event);

  if (!event || (sales.status === 'loading' && !sales.data)) return <SummarySkeleton />;

  if (sales.status === 'error') {
    return (
      <div className="nv-card">
        <ErrorState message={sales.error} onRetry={sales.reload} />
      </div>
    );
  }

  const { orders, stats, guestList } = sales.data;
  const gl = guestList || event?.guestList || null;
  const totals = eventSales(event, orders, { listConsumesCapacity: gl?.consumesEventCapacity !== false && !!guestList });
  const { sold, capacity } = totals;
  const listEnabled = gl?.enabled === true;
  const signedUp = Number(stats?.totals?.list?.signedUp) || 0;
  const hasSales = orders.some((o) => SHOWN_STATUSES.has(o?.status));
  const listDetail = totals.listInCapacity > 0 ? `Incluye ${intFmt(totals.listInCapacity)} de lista` : '';
  const doorPct = door.status === 'ok' && door.checkins > 0 ? attendancePct([{ eventId: id, checkins: door.checkins }], orders) : null;
  const doorDetail =
    door.status === 'error' ? 'Sin datos de la puerta'
      : door.status === 'loading' ? ' '
      : door.checkins === 0 ? 'Aún no ha entrado nadie'
      : doorPct !== null ? `${doorPct} % de las entradas` : undefined;

  return (
    <div className="nv-summary">
      <div className="nv-kpi-grid nv-kpi-grid-5">
        <Kpi
          label="Ingresos para el club"
          value={eur(totals.cents)}
          detail={`${plural(totals.tickets, 'entrada', 'entradas')} · ${intFmt(totals.listPaid)} de lista`}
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
          ) : null}
          {(listDetail || !capacity) && (
            <div className="nv-kpi-help">{[!capacity ? 'Sin límite de aforo' : '', listDetail].filter(Boolean).join(' · ')}</div>
          )}
        </div>
        <Kpi
          label="En lista"
          value={intFmt(signedUp)}
          detail={stats ? (listEnabled ? 'Apuntados por promotores' : 'La lista no está activada') : 'Sin datos de la lista'}
        />
        <Kpi label="Marcados como Voy" value={intFmt(attendeesCount(event))} detail="En la app" />
        <Kpi
          label="Check-ins"
          value={door.status === 'ok' ? intFmt(door.checkins) : door.status === 'loading' ? '…' : '—'}
          detail={doorDetail}
        />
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
          <SalesCard event={event} sales={sales.data} />
        </div>
        <aside className="nv-summary-side" aria-label="Puerta, promotores y pedidos">
          <DoorCard id={id} door={door} />
          <TopPromoters id={id} stats={stats} />
          <LatestOrders orders={orders} stats={stats} clubId={sales.data.clubId} id={id} />
        </aside>
      </div>
    </div>
  );
}

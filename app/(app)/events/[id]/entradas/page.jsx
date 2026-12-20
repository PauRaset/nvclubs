'use client';
// Pestaña Entradas: tandas del evento en SOLO LECTURA.
// Las tandas se siguen editando en Datos: el backend solo las guarda con el
// PUT completo del evento (título, fechas, acceso, precio, aforo…) y enviarlo
// desde aquí podría pisar datos con una copia antigua. Ver el informe de la fase 2B.
import { useEventDetail } from '@/components/event/EventContext';
import useEventSales from '@/components/event/useEventSales';
import PromoterListSales from '@/components/event/PromoterListSales';
import { listWasActive } from '@/lib/eventMetrics';
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { formatEUR } from '@/lib/price';
import { minTierPrice } from '@/components/TicketTiersEditor';

const num = (v) => Number(v) || 0;
const unlimited = (t) => num(t?.quantity) === 0;

function capacityOf(event, tiers) {
  const cap = num(event?.capacity);
  if (cap > 0) return cap;
  if (tiers.length && tiers.every((t) => !unlimited(t))) return tiers.reduce((s, t) => s + num(t.quantity), 0);
  return null;
}

/** Lista de promotores en solo lectura (se gestiona en la pestaña Lista). */
function ListBlock({ id, event }) {
  const sales = useEventSales(id);
  const link = <Button variant="ghost" size="sm" href={`/events/${id}/lista`}>Ir a Lista</Button>;
  if (sales.status === 'loading' && !sales.data) {
    return <Card title="Lista de promotores"><Skeleton lines={3} /></Card>;
  }
  if (sales.status === 'error') {
    return <Card title="Lista de promotores"><ErrorState message={sales.error} onRetry={sales.reload} /></Card>;
  }
  const { orders, stats, guestList } = sales.data;
  const gl = guestList || event?.guestList || null;
  if (!listWasActive(gl, stats, orders)) return null;
  return (
    <Card
      title="Lista de promotores"
      subtitle={gl?.enabled === true ? undefined : 'La lista no está activada ahora; estas son sus ventas.'}
      actions={link}
      padding="none"
    >
      <PromoterListSales stats={stats} orders={orders} guestList={gl} />
      <p className="nv-hint nv-list-ro-hint">
        Los promotores, los cupos y el precio de la lista se cambian en la pestaña Lista.
      </p>
    </Card>
  );
}

export default function EventTicketsTab() {
  const { id, event, status, canEdit } = useEventDetail();
  const datosHref = `/events/${id}/datos`;
  // Sin permiso para editar el evento (canEdit false): sin enlaces a Datos.
  const editLink = canEdit === false ? null : <Button variant="secondary" href={datosHref}>Editar en Datos</Button>;

  if (!event && status === 'loading') {
    return <Card title="Entradas y tandas"><Skeleton lines={4} /></Card>;
  }
  if (!event) return null;

  const tiers = (Array.isArray(event.ticketTiers) ? [...event.ticketTiers] : []).sort((a, b) => num(a.order) - num(b.order));
  const cap = capacityOf(event, tiers);
  const access = event.accessType;

  if (access !== 'paid') {
    return (
      <div className="nv-stack">
        <Card title="Entradas y tandas" actions={editLink}>
          <EmptyState
            title={access === 'free_limited' ? `Gratis con aforo${cap ? ` · ${cap} plazas` : ''}` : 'Entrada libre'}
            description="Este evento es gratis: no se venden entradas. Para venderlas, cambia el tipo de acceso a «De pago» en Datos."
            action={canEdit === false ? undefined : <Button href={datosHref}>Ir a Datos</Button>}
          />
        </Card>
        <ListBlock id={id} event={event} />
      </div>
    );
  }

  const from = tiers.length ? minTierPrice(tiers) : num(event.price) || null;
  const summary = [
    `Aforo ${cap ?? 'sin límite'}`,
    from !== null && from !== undefined ? `desde ${formatEUR(from)}` : null,
    tiers.length ? `${tiers.length} ${tiers.length === 1 ? 'tanda' : 'tandas'}` : 'precio único',
  ].filter(Boolean);

  return (
    <div className="nv-stack">
      <Card title="Entradas y tandas" actions={editLink}>
        <p className="nv-tiers-summary" style={{ margin: '0 0 12px' }}>
          <strong>{summary[0]}</strong> · {summary.slice(1).join(' · ')}
        </p>

        {tiers.length === 0 ? (
          <p className="nv-muted" style={{ margin: 0 }}>
            Precio único de {formatEUR(num(event.price))}. Para vender por tandas (Early, General, Taquilla…), actívalas en Datos.
          </p>
        ) : (
          <ul className="nv-tier-ro-list" aria-label="Tandas">
            {tiers.map((t, i) => {
              const sold = num(t.sold);
              const paused = t.active === false;
              return (
                <li key={t.tierId || i} className={`nv-tier-ro${paused ? ' is-paused' : ''}`}>
                  <div className="nv-tier-ro-name">
                    <strong>{t.name || `Tanda ${i + 1}`}</strong>
                    {t.containsAlcohol && <span className="nv-small nv-muted">Incluye alcohol</span>}
                  </div>
                  <span className="nv-tier-ro-price">{formatEUR(num(t.priceEUR))}</span>
                  <span className="nv-tier-ro-qty">{unlimited(t) ? 'Sin límite' : `${num(t.quantity)} plazas`}</span>
                  <span className="nv-tier-ro-sold">
                    {unlimited(t) ? `${sold} vendidas` : `${sold} de ${num(t.quantity)} vendidas`}
                  </span>
                  <Badge tone={paused ? 'neutral' : 'success'}>{paused ? 'Pausada' : 'Activa'}</Badge>
                </li>
              );
            })}
          </ul>
        )}

        <p className="nv-hint" style={{ marginTop: 14 }}>
          Las tandas, precios y cantidades se cambian en Datos, junto con el tipo de acceso y el aforo, y se guardan con el resto del evento.
        </p>
      </Card>
      <ListBlock id={id} event={event} />
    </div>
  );
}

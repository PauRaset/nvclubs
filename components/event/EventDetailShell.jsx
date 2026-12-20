'use client';
// Cabecera común y pestañas de la ficha del evento (/events/[id]/*).
// Las pestañas son rutas: funcionan con «atrás» y se pueden compartir.
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import { EventProvider, useEventDetail } from '@/components/event/EventContext';
import { Badge, Button, ErrorState, Skeleton, Tabs } from '@/components/ui';
import { eventImage, formatEventDateRange, minAgeLabel, saleStatus } from '@/lib/eventMetrics';

const TABS = [
  { value: 'resumen', label: 'Resumen', path: '' },
  { value: 'datos', label: 'Datos', path: '/datos' },
  { value: 'entradas', label: 'Entradas', path: '/entradas' },
  { value: 'lista', label: 'Lista', path: '/lista' },
  { value: 'fotos', label: 'Fotos', path: '/fotos' },
  { value: 'qr', label: 'QR', path: '/qr' },
];

function activeTab(pathname, id) {
  const rest = (pathname || '').split(`/events/${id}`)[1] || '';
  const seg = rest.replace(/^\//, '').split('/')[0];
  return TABS.find((t) => t.value === seg)?.value || 'resumen';
}

function Header({ current }) {
  const { id, event, status, canEdit } = useEventDetail();
  const title = event?.title || (status === 'loading' ? '' : 'Evento sin título');
  const sale = event ? saleStatus(event) : null;
  const src = event ? eventImage(event) : '';

  return (
    <>
      <nav className="nv-event-crumbs" aria-label="Migas de pan">
        <Link href="/events">Eventos</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{title || '…'}</span>
      </nav>

      <header className="nv-event-head">
        <div className="nv-event-id">
          <div className="nv-cover nv-event-thumb" aria-hidden="true">
            {src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt="" />
            ) : (
              <div className="nv-cover-empty" />
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            {status === 'loading' && !event ? (
              <>
                <Skeleton width={260} height={26} />
                <Skeleton width={180} style={{ marginTop: 10 }} />
              </>
            ) : (
              <>
                <h1 className="nv-page-title">{title}</h1>
                {event && (
                  <div className="nv-event-meta">
                    <Badge tone={sale.tone}>{sale.label}</Badge>
                    <span>{formatEventDateRange(event)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{minAgeLabel(event)}</span>
                    {event.promotionsEnabled && <Badge tone="info">Promociones activadas</Badge>}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* «Compartir» no aparece: ninguna respuesta del backend trae un enlace público del evento. */}
        <div className="nv-page-actions">
          <Button variant="secondary" href={`/scanner?event=${encodeURIComponent(id)}`}>Abrir puerta</Button>
          {/* Sin permiso (canEdit false) no hay «Editar»; mientras se sabe, tampoco. */}
          {current !== 'datos' && canEdit === true && <Button href={`/events/${id}/datos`}>Editar evento</Button>}
        </div>
      </header>
    </>
  );
}

function Body({ children }) {
  const { id, status, error, retry } = useEventDetail();
  const pathname = usePathname();
  const current = activeTab(pathname, id);

  if (status === 'error') {
    return (
      <>
        <nav className="nv-event-crumbs" aria-label="Migas de pan">
          <Link href="/events">Eventos</Link>
        </nav>
        <div className="nv-card">
          <ErrorState message={error} onRetry={retry} />
        </div>
      </>
    );
  }

  return (
    <>
      <Header current={current} />
      <div className="nv-event-tabs">
        <Tabs
          label="Secciones del evento"
          value={current}
          items={TABS.map((t) => ({ value: t.value, label: t.label, href: `/events/${id}${t.path}` }))}
        />
      </div>
      {children}
    </>
  );
}

export default function EventDetailShell({ children }) {
  const { id } = useParams();
  return (
    <RequireClub>
      <EventProvider id={id}>
        <Body>{children}</Body>
      </EventProvider>
    </RequireClub>
  );
}

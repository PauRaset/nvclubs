'use client';
// Pestaña Datos: el formulario completo del evento. Al guardar se queda aquí
// (EventForm muestra «Cambios guardados» y pasa a mostrar el evento guardado)
// y se refresca la cabecera de la ficha.
// Si esta cuenta no puede editar el evento (canEdit false en /api/events/mine),
// no se abre el formulario: se ven sus datos en solo lectura.
import { useState } from 'react';
import EventForm from '@/components/EventForm';
import { useEventDetail } from '@/components/event/EventContext';
import { Card, Skeleton } from '@/components/ui';
import { formatEventDateRange, minAgeLabel } from '@/lib/eventMetrics';

const ACCESS = { paid: 'De pago', free_limited: 'Gratis con aforo', free: 'Entrada libre' };

function addressOf(ev) {
  const loc = ev?.location;
  const parts = [ev?.venue || ev?.venueName, typeof loc === 'string' ? loc : loc?.address || loc?.name, ev?.city].filter(Boolean);
  return [...new Set(parts.map(String))].join(' · ');
}

function ReadOnlyData({ event }) {
  const cap = Number(event?.capacity) || 0;
  const rows = [
    ['Título', event?.title || 'Evento sin título'],
    ['Fecha', formatEventDateRange(event)],
    ['Lugar', addressOf(event) || 'Sin ubicación'],
    ['Acceso', ACCESS[event?.accessType] || '—'],
    ['Aforo', cap > 0 ? String(cap) : 'Sin límite'],
    ['Edad', minAgeLabel(event)],
  ];
  return (
    <Card title="Datos del evento" subtitle="Solo lectura">
      <div role="note" className="nv-notice nv-notice-warn" style={{ marginBottom: 16 }}>
        Este evento lo creó otra cuenta. Puedes ver sus datos y su actividad, pero solo esa cuenta puede editarlo o borrarlo.
      </div>
      <dl className="nv-ro-data">
        {rows.map(([k, v]) => (
          <div key={k} className="nv-ro-data-row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {event?.description && (
          <div className="nv-ro-data-row is-wide">
            <dt>Descripción</dt>
            <dd style={{ whiteSpace: 'pre-line' }}>{event.description}</dd>
          </div>
        )}
      </dl>
    </Card>
  );
}

export default function EventDataTab() {
  const { event, reload, canEdit } = useEventDetail();
  // El formulario se monta con el evento tal como estaba al entrar; si recibiera el
  // evento recargado tras guardar, volvería a pedir la galería y a pintar la portada.
  const [initial, setInitial] = useState(event);
  if (!initial && event) setInitial(event);

  // Hasta saber si se puede editar (canEdit null), no se abre el formulario.
  if (!initial || canEdit === null) {
    return (
      <Card>
        <Skeleton lines={6} height={18} />
      </Card>
    );
  }

  if (canEdit === false) return <ReadOnlyData event={event || initial} />;

  return <EventForm mode="edit" initial={initial} onSaved={() => reload()} />;
}

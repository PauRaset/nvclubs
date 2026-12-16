'use client';
// Pestaña Datos: el formulario completo del evento, como estaba en /events/[id].
// Al guardar ya no se va a /events: se queda aquí (EventForm muestra el aviso
// «Cambios guardados») y se refresca la cabecera.
import { useState } from 'react';
import EventForm from '@/components/EventForm';
import { useEventDetail } from '@/components/event/EventContext';
import { Card, Skeleton } from '@/components/ui';

export default function EventDataTab() {
  const { event, reload } = useEventDetail();
  // El formulario se monta con el evento tal como estaba al entrar; si recibiera el
  // evento recargado tras guardar, volvería a pedir la galería y a pintar la portada.
  const [initial, setInitial] = useState(event);
  if (!initial && event) setInitial(event);

  if (!initial) {
    return (
      <Card>
        <Skeleton lines={6} height={18} />
      </Card>
    );
  }

  return (
    <Card title="Datos del evento" subtitle="Edita los campos y guarda los cambios cuando termines.">
      <EventForm mode="edit" initial={initial} onSaved={() => reload()} />
    </Card>
  );
}

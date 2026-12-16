'use client';
// Pestaña Datos: el formulario completo del evento. Al guardar se queda aquí
// (EventForm muestra «Cambios guardados» y pasa a mostrar el evento guardado)
// y se refresca la cabecera de la ficha.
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

  return <EventForm mode="edit" initial={initial} onSaved={() => reload()} />;
}

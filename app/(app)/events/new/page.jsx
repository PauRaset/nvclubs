'use client';
// Crear evento: el mismo formulario que la pestaña Datos, con las entradas
// incluidas para crear el evento con sus tandas en un solo paso. Al crear,
// lleva a la ficha del evento.
import { useRouter } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import EventForm from '@/components/EventForm';
import { PageHeader } from '@/components/ui';

export default function NewEventPage() {
  const router = useRouter();
  return (
    <RequireClub>
      <PageHeader back={{ href: '/events', label: 'Eventos' }} title="Nuevo evento" />
      <EventForm mode="create" onSaved={(ev) => router.push(`/events/${ev._id || ev.id}`)} />
    </RequireClub>
  );
}

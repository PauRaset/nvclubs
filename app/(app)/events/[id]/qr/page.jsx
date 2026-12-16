'use client';
// Pestaña QR: el QR del evento (ver, copiar, descargar y generar uno nuevo).
import EventQrPanel from '@/components/event/EventQrPanel';
import { useEventDetail } from '@/components/event/EventContext';

export default function EventQrTab() {
  const { id } = useEventDetail();
  return <EventQrPanel id={id} />;
}

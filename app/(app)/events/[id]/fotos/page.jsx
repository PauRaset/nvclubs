'use client';
// Pestaña Fotos: moderación de las fotos subidas por los asistentes.
import EventPhotosModeration from '@/components/event/EventPhotosModeration';
import { useEventDetail } from '@/components/event/EventContext';

export default function EventPhotosTab() {
  const { id } = useEventDetail();
  return <EventPhotosModeration id={id} />;
}

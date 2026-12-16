'use client';
// Pestaña Lista: configuración de la lista de promotores y resultados por promotor,
// los mismos componentes que había en /events/[id].
import EventGuestListEditor from '@/components/EventGuestListEditor';
import PromoterStatsPanel from '@/components/PromoterStatsPanel';
import { useEventDetail } from '@/components/event/EventContext';
import { Card, Skeleton } from '@/components/ui';

export default function EventGuestListTab() {
  const { id, event } = useEventDetail();
  if (!event) {
    return (
      <Card>
        <Skeleton lines={5} height={18} />
      </Card>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <EventGuestListEditor eventId={id} event={event} />
      <PromoterStatsPanel eventId={id} />
    </div>
  );
}

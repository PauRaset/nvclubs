'use client';
// Pestaña Entradas: de momento las tandas se editan en Datos («Acceso y entradas»).
import { useEventDetail } from '@/components/event/EventContext';
import { Button, Card } from '@/components/ui';

export default function EventTicketsTab() {
  const { id } = useEventDetail();
  return (
    <Card title="Entradas y tandas">
      <p className="nv-muted" style={{ marginTop: 0 }}>
        El tipo de acceso, el aforo, las tandas, los precios y la edad mínima se editan en la pestaña Datos,
        en el apartado «Acceso y entradas». Las ventas de cada tanda están en Resumen.
      </p>
      <div className="nv-row" style={{ gap: 8 }}>
        <Button href={`/events/${id}/datos`}>Ir a Datos</Button>
        <Button variant="secondary" href={`/events/${id}`}>Ver ventas en Resumen</Button>
      </div>
    </Card>
  );
}

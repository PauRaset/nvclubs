// Ficha del evento: cabecera común (migas, portada, título, estado, fecha, edad
// mínima y acciones) y pestañas como rutas:
//   /events/[id]          Resumen
//   /events/[id]/datos    Datos (formulario completo)
//   /events/[id]/entradas Entradas
//   /events/[id]/lista    Lista de promotores y resultados
//   /events/[id]/fotos    Moderación de fotos
//   /events/[id]/qr       QR del evento
// Componente de servidor (por el título); la cabecera es cliente.
import EventDetailShell from '@/components/event/EventDetailShell';

export const metadata = { title: { absolute: 'Evento · NightVibe Clubs' } };

export default function EventLayout({ children }) {
  return <EventDetailShell>{children}</EventDetailShell>;
}

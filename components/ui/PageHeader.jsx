// Cabecera de página: título (26-28 px), subtítulo corto opcional, acciones y «volver».
//   <PageHeader title="Eventos" actions={<Button href="/events/new">Crear evento</Button>} />
//   <PageHeader back={{ href: '/events', label: 'Eventos' }} title="Fiesta de fin de año" subtitle="Sáb 31 dic · 23:30" />
//   <PageHeader eyebrow="Martes, 16 de diciembre" title="Hola, Sala Aurora" />   // texto pequeño encima del título
import Link from 'next/link';

export default function PageHeader({ title, subtitle, actions, back, eyebrow }) {
  return (
    <header className="nv-page-header">
      <div style={{ minWidth: 0 }}>
        {back && (
          <Link href={back.href} className="nv-page-back">
            <span aria-hidden="true">←</span> {back.label}
          </Link>
        )}
        {eyebrow && <p className="nv-page-eyebrow">{eyebrow}</p>}
        <h1 className="nv-page-title">{title}</h1>
        {subtitle && <p className="nv-page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="nv-page-actions">{actions}</div>}
    </header>
  );
}

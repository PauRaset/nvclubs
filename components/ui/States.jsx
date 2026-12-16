'use client';
// Estados de página: vacío, error (con Reintentar) y esqueleto de carga.
//   <EmptyState title="Todavía no hay eventos" description="Crea el primero para empezar a vender."
//               action={<Button href="/events/new">Crear evento</Button>} />
//   <ErrorState message="No se han podido cargar los eventos." onRetry={load} />
//   <Skeleton height={20} width="40%" />   <Skeleton lines={3} />
import Button from '@/components/ui/Button';

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="nv-empty">
      {icon && <div className="nv-empty-icon" aria-hidden="true">{icon}</div>}
      {title && <div className="nv-empty-title">{title}</div>}
      {description && <div className="nv-empty-text">{description}</div>}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Algo ha fallado', message, onRetry, retryLabel = 'Reintentar' }) {
  return (
    <div className="nv-empty" role="alert">
      <div className="nv-empty-icon is-error" aria-hidden="true">!</div>
      <div className="nv-empty-title">{title}</div>
      {message && <div className="nv-empty-text">{message}</div>}
      {onRetry && (
        <div style={{ marginTop: 8 }}>
          <Button variant="secondary" onClick={onRetry}>{retryLabel}</Button>
        </div>
      )}
    </div>
  );
}

export function Skeleton({ width = '100%', height = 14, radius, lines, style }) {
  if (lines) {
    return (
      <div aria-hidden="true" style={{ display: 'grid', gap: 10, ...style }}>
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className="nv-skeleton" style={{ height, width: i === lines - 1 ? '60%' : '100%', borderRadius: radius }} />
        ))}
      </div>
    );
  }
  return <div aria-hidden="true" className="nv-skeleton" style={{ width, height, borderRadius: radius, ...style }} />;
}

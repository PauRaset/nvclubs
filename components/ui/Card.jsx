// Tarjeta (fondo --nv-surface, borde, radio 16).
//   <Card title="Ventas" actions={<Button variant="ghost">Ver</Button>}>…</Card>
//   <Card padding="none">…</Card>   // sin relleno (p. ej. con una tabla dentro)
export default function Card({ title, subtitle, actions, padding = 'md', as: Tag = 'section', className = '', children, ...rest }) {
  const pad = padding === 'none' ? ' nv-card-flush' : padding === 'sm' ? ' nv-card-sm' : '';
  return (
    <Tag className={`nv-card${pad}${className ? ` ${className}` : ''}`} {...rest}>
      {(title || actions) && (
        <header className="nv-card-head">
          <div style={{ minWidth: 0 }}>
            {title && <h2 className="nv-card-title">{title}</h2>}
            {subtitle && <p className="nv-card-subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="nv-card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </Tag>
  );
}

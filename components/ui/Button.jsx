'use client';
// Botón del sistema. variant: primary (degradado, texto oscuro) | secondary (borde)
// | ghost | danger. Altura mínima 44 px (36 px con size="sm", solo en ordenador).
// Con href se pinta como enlace de Next.
//
//   <Button onClick={guardar}>Guardar</Button>
//   <Button variant="secondary" href="/events/new">Crear evento</Button>
//   <Button variant="danger" loading={borrando}>Eliminar</Button>
import Link from 'next/link';

export default function Button({
  variant = 'primary',
  size,
  block = false,
  loading = false,
  href,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}) {
  const cls = [
    'nv-btn',
    `nv-btn-${variant}`,
    size === 'sm' ? 'nv-btn-sm' : '',
    block ? 'nv-btn-block' : '',
    className,
  ].filter(Boolean).join(' ');

  if (href && !disabled) {
    return (
      <Link href={href} className={cls} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="nv-btn-spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

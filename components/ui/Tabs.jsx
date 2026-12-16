'use client';
// Pestañas: la activa con subrayado cian. Dos formas:
//
// 1) Estado local (botones; con flechas ←/→ se cambia de pestaña):
//   <Tabs
//     items={[{ value: 'pending', label: 'Pendientes', count: 4 }, { value: 'approved', label: 'Aprobadas' }]}
//     value={tab}
//     onChange={setTab}
//     label="Estado de las fotos"
//   />
//
// 2) Rutas (enlaces: funcionan con «atrás» y se pueden compartir). Activa la de
//    `value`; en móvil se desplazan en horizontal y la activa se mantiene a la vista.
//   <Tabs
//     label="Secciones del evento"
//     value="resumen"
//     items={[{ value: 'resumen', label: 'Resumen', href: `/events/${id}` }, …]}
//   />
import { useEffect, useRef } from 'react';
import Link from 'next/link';

function Count({ value }) {
  if (value === undefined || value === null) return null;
  return <span className="nv-tab-count">{value}</span>;
}

function LinkTabs({ items, value, label }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current?.querySelector('[aria-current="page"]');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [value]);
  return (
    <nav ref={ref} aria-label={label} className="nv-tabs">
      {items.map((it) => {
        const active = it.value === value;
        return (
          <Link
            key={it.value}
            href={it.href}
            className={`nv-tab${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            scroll={false}
          >
            {it.label}
            <Count value={it.count} />
          </Link>
        );
      })}
    </nav>
  );
}

export default function Tabs({ items = [], value, onChange, label }) {
  if (items.length && items.every((it) => it.href)) {
    return <LinkTabs items={items} value={value} label={label} />;
  }

  const onKey = (e, idx) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = items[(idx + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length];
    onChange?.(next.value);
    e.currentTarget.parentElement?.querySelector(`[data-value="${next.value}"]`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="nv-tabs">
      {items.map((it, idx) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            data-value={it.value}
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`nv-tab${active ? ' is-active' : ''}`}
            onClick={() => onChange?.(it.value)}
            onKeyDown={(e) => onKey(e, idx)}
          >
            {it.label}
            <Count value={it.count} />
          </button>
        );
      })}
    </div>
  );
}

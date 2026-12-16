'use client';
// Pestañas: la activa con subrayado cian. Con flechas ←/→ se cambia de pestaña.
//   <Tabs
//     items={[{ value: 'pending', label: 'Pendientes', count: 4 }, { value: 'approved', label: 'Aprobadas' }]}
//     value={tab}
//     onChange={setTab}
//     label="Estado de las fotos"
//   />
export default function Tabs({ items = [], value, onChange, label }) {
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
            {it.count !== undefined && it.count !== null && <span className="nv-tab-count">{it.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

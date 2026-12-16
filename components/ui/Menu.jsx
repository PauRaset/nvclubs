'use client';
// Menú «⋯» con acciones. Se cierra con Escape, al pulsar fuera o al elegir.
//   <Menu
//     label="Más acciones de la tanda 1"
//     items={[
//       { label: 'Pausar', onSelect: pausar },
//       { label: 'Eliminar', danger: true, onSelect: eliminar, disabled: tieneVentas, reason: 'Tiene entradas vendidas' },
//     ]}
//   />
import { useEffect, useId, useRef, useState } from 'react';

export default function Menu({ label, items = [], align = 'end' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const btnRef = useRef(null);
  const menuId = `m${useId().replace(/:/g, '')}`;

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const list = [...(ref.current?.querySelectorAll('[role="menuitem"]:not([aria-disabled="true"])') || [])];
        if (!list.length) return;
        const i = list.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
        list[next].focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="nv-menu" ref={ref}>
      <button
        ref={btnRef}
        type="button"
        className="nv-icon-btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={label} className={`nv-menu-list${align === 'start' ? ' is-start' : ''}`}>
          {items.map((it) => (
            <div key={it.label} className="nv-menu-item-wrap">
              <button
                type="button"
                role="menuitem"
                className={`nv-menu-item${it.danger ? ' is-danger' : ''}`}
                aria-disabled={it.disabled ? 'true' : undefined}
                onClick={() => {
                  if (it.disabled) return;
                  setOpen(false);
                  it.onSelect?.();
                }}
              >
                {it.label}
              </button>
              {it.disabled && it.reason && <div className="nv-menu-reason">{it.reason}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

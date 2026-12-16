'use client';

// Interruptor accesible (role="switch") con las clases nv-switch de globals.css.
//   <Switch checked={on} onChange={setOn} label="Activar lista" />
// Sin label visible, pasa ariaLabel.
export default function Switch({ checked, onChange, label, ariaLabel, disabled = false, id, style, className = '' }) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked ? 'true' : 'false'}
      aria-label={label ? undefined : ariaLabel}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`nv-switch${className ? ` ${className}` : ''}`}
      style={style}
    >
      <span className="nv-switch-track" aria-hidden="true">
        <span className="nv-switch-thumb" />
      </span>
      {label && <span>{label}</span>}
    </button>
  );
}

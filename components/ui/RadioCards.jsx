'use client';
// Opciones como tarjetas (radio). La tarjeta elegida, con borde cian.
//   <RadioCards name="accessType" label="Tipo de acceso" value={tipo} onChange={setTipo}
//     options={[{ value: 'paid', label: 'De pago', help: 'Se venden entradas.' }, …]} />
export default function RadioCards({ name, label, value, onChange, options = [], disabled = false, describedBy, columns }) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-describedby={describedBy}
      className="nv-radio-cards"
      style={columns ? { '--nv-radio-cols': columns } : undefined}
    >
      {options.map((opt) => {
        const checked = value === opt.value;
        const off = disabled || opt.disabled;
        return (
          <label key={opt.value} className={`nv-radio-card${checked ? ' is-checked' : ''}${off ? ' is-disabled' : ''}`}>
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={checked}
              disabled={off}
              onChange={() => onChange?.(opt.value)}
            />
            <span className="nv-radio-card-mark" aria-hidden="true" />
            <span className="nv-radio-card-body">
              <span className="nv-radio-card-title">{opt.label}</span>
              {opt.help && <span className="nv-radio-card-help">{opt.help}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

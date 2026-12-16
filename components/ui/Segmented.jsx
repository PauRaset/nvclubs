'use client';
// Control segmentado (radio): una opción de varias, en una sola fila.
//   <Segmented name="minAge" label="Edad mínima" value={18} onChange={setEdad}
//     options={[{ value: 16, label: '+16' }, { value: 18, label: '+18' }, { value: 21, label: '+21' }]} />
export default function Segmented({ name, label, value, onChange, options = [], disabled = false, describedBy }) {
  return (
    <div role="radiogroup" aria-label={label} aria-describedby={describedBy} className="nv-segmented">
      {options.map((opt) => {
        const checked = value === opt.value;
        return (
          <label key={String(opt.value)} className={`nv-segment${checked ? ' is-checked' : ''}`}>
            <input
              type="radio"
              name={name}
              value={String(opt.value)}
              checked={checked}
              disabled={disabled}
              onChange={() => onChange?.(opt.value)}
            />
            <span>{opt.label}</span>
          </label>
        );
      })}
    </div>
  );
}

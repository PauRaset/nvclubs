// Barra de progreso con el degradado de marca.
//   <ProgressBar value={128} max={200} label="Vendidas" />        // muestra «128 / 200»
//   <ProgressBar value={0.4} max={1} showValue={false} />
//   <ProgressBar value={32} max={50} showValue={false} ariaLabel="Vendidas" />   // solo la barra (p. ej. en una tabla)
export default function ProgressBar({ value = 0, max = 100, label, showValue = true, valueText, ariaLabel }) {
  const safeMax = Number(max) > 0 ? Number(max) : 100;
  const v = Math.min(Math.max(Number(value) || 0, 0), safeMax);
  const pct = Math.round((v / safeMax) * 100);
  return (
    <div className="nv-progress">
      {(label || showValue) && (
        <div className="nv-progress-head">
          {label && <span>{label}</span>}
          {showValue && <span className="nv-progress-value">{valueText ?? `${v} / ${safeMax}`}</span>}
        </div>
      )}
      <div
        className="nv-progress-track"
        role="progressbar"
        aria-label={ariaLabel || label}
        aria-valuetext={valueText ?? `${v} / ${safeMax}`}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={v}
      >
        <div className="nv-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

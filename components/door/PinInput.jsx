'use client';
// PIN de 6 cifras en 6 casillas grandes. Es UN solo <input inputMode="numeric">
// por encima de las casillas: así funcionan pegar, el autocompletado del
// teclado y borrar sin saltar de campo en campo.
import { forwardRef } from 'react';

const LENGTH = 6;

const PinInput = forwardRef(function PinInput({ id, value, onChange, onComplete, disabled, invalid, describedBy }, ref) {
  const digits = String(value || '').slice(0, LENGTH);

  function handle(e) {
    const next = e.target.value.replace(/\D/g, '').slice(0, LENGTH);
    onChange(next);
    if (next.length === LENGTH && digits.length < LENGTH) onComplete?.(next);
  }

  return (
    <div className={`nv-pin${invalid ? ' is-invalid' : ''}${disabled ? ' is-disabled' : ''}`}>
      <input
        ref={ref}
        id={id}
        className="nv-pin-input"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        maxLength={LENGTH}
        value={digits}
        onChange={handle}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      />
      <div className="nv-pin-boxes" aria-hidden="true">
        {Array.from({ length: LENGTH }).map((_, i) => (
          <span
            key={i}
            className={`nv-pin-box${i < digits.length ? ' is-filled' : ''}${i === Math.min(digits.length, LENGTH - 1) ? ' is-current' : ''}`}
          >
            {i < digits.length ? '•' : ''}
          </span>
        ))}
      </div>
    </div>
  );
});

export default PinInput;

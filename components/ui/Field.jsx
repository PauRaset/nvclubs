'use client';
// Campos con etiqueta, ayuda y error, enlazados por id (accesibles).
//   <Input label="Título" value={t} onChange={(e) => setT(e.target.value)} required />
//   <Textarea label="Descripción" hint="Máximo 300 caracteres" />
//   <Select label="Edad mínima" value={edad} onChange={…}>
//     <option value="18">+18</option>
//   </Select>
//   <Input label="Aforo" error="Tiene que ser un número" />
import { useId } from 'react';

export function Label({ htmlFor, children, required }) {
  return (
    <label className="nv-label" htmlFor={htmlFor}>
      {children}
      {required && <span className="nv-label-req" aria-hidden="true"> *</span>}
    </label>
  );
}

function Field({ id, label, hint, error, required, children }) {
  return (
    <div className="nv-field">
      {label && <Label htmlFor={id} required={required}>{label}</Label>}
      {children}
      {error ? (
        <p id={`${id}-error`} className="nv-field-error" role="alert">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="nv-hint">{hint}</p>
      ) : null}
    </div>
  );
}

function useFieldProps({ id, hint, error }) {
  const auto = useId();
  const fieldId = id || `f${auto.replace(/:/g, '')}`;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;
  return { fieldId, describedBy };
}

export function Input({ id, label, hint, error, required, className = '', ...rest }) {
  const { fieldId, describedBy } = useFieldProps({ id, hint, error });
  return (
    <Field id={fieldId} label={label} hint={hint} error={error} required={required}>
      <input
        id={fieldId}
        className={`nv-input ${className}`.trim()}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
    </Field>
  );
}

export function Textarea({ id, label, hint, error, required, className = '', ...rest }) {
  const { fieldId, describedBy } = useFieldProps({ id, hint, error });
  return (
    <Field id={fieldId} label={label} hint={hint} error={error} required={required}>
      <textarea
        id={fieldId}
        className={`nv-textarea ${className}`.trim()}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
    </Field>
  );
}

export function Select({ id, label, hint, error, required, className = '', children, ...rest }) {
  const { fieldId, describedBy } = useFieldProps({ id, hint, error });
  return (
    <Field id={fieldId} label={label} hint={hint} error={error} required={required}>
      <select
        id={fieldId}
        className={`nv-select ${className}`.trim()}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      >
        {children}
      </select>
    </Field>
  );
}

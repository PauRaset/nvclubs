'use client';

// Bloque "Premio para menores de 18 (opcional)" de un nivel de promociones.
//   value: { title, description, minorsAllowed } (ver lib/minorRewards.js)
//   onChange(changes): cambios parciales
//   onUseTemplate: si se pasa y no hay título, muestra «Usar propuesta sin alcohol»
//   draft: marca el bloque como propuesta sin guardar
import {
  MINOR_REWARD_TITLE_MAX,
  MINOR_REWARD_DESCRIPTION_MAX,
  MINORS_NO_REWARD_TEXT,
  minorRewardStatus,
} from '@/lib/minorRewards';

const box = (error, draft) => ({
  display: 'grid',
  gap: 12,
  padding: 14,
  borderRadius: 14,
  border: error
    ? '1px solid rgba(244,63,94,0.55)'
    : draft
      ? '1px dashed rgba(0,229,255,0.45)'
      : '1px solid rgba(255,255,255,0.08)',
  background: error ? 'rgba(244,63,94,0.06)' : draft ? 'rgba(0,229,255,0.04)' : 'rgba(255,255,255,0.02)',
});

const defaultInput = {
  width: '100%',
  minHeight: 48,
  borderRadius: 12,
  border: '1px solid rgba(255,255,255,0.08)',
  background: 'rgba(255,255,255,0.03)',
  color: '#e5e7eb',
  padding: '0 14px',
  outline: 'none',
  fontSize: 14,
};

const defaultTextarea = {
  ...defaultInput,
  minHeight: 84,
  padding: '12px 14px',
  resize: 'vertical',
};

const labelStyle = { display: 'grid', gap: 8, color: '#cbd5e1', fontSize: 13, fontWeight: 700 };
const helperStyle = { color: '#94a3b8', fontSize: 12.5, lineHeight: 1.5, fontWeight: 400 };

export default function MinorRewardFields({
  idPrefix = 'minor',
  value,
  onChange,
  error = '',
  draft = false,
  onUseTemplate,
  inputStyle = defaultInput,
  textareaStyle = defaultTextarea,
}) {
  const form = value || { title: '', description: '', minorsAllowed: false };
  const status = minorRewardStatus(form);
  const titleLen = String(form.title || '').length;
  const descLen = String(form.description || '').length;

  return (
    <div style={box(error, draft)}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ color: '#cbd5e1', fontSize: 14, fontWeight: 700 }}>Premio para menores de 18 (opcional)</div>
        {draft && <span className="nv-badge nv-badge-indigo">Propuesta sin guardar</span>}
      </div>

      {error && (
        <div role="alert" style={{ color: '#fda4af', fontSize: 13, fontWeight: 700, lineHeight: 1.5 }}>
          {error}
        </div>
      )}

      <label style={labelStyle}>
        Título
        <input
          id={`${idPrefix}-title`}
          value={form.title}
          maxLength={MINOR_REWARD_TITLE_MAX}
          onChange={(e) => onChange?.({ title: e.target.value })}
          placeholder="Ej.: Refresco o mocktail gratis"
          style={{ ...inputStyle, minHeight: 48 }}
        />
        <span style={helperStyle}>{titleLen}/{MINOR_REWARD_TITLE_MAX}</span>
      </label>

      <label style={labelStyle}>
        Descripción
        <textarea
          id={`${idPrefix}-description`}
          value={form.description}
          maxLength={MINOR_REWARD_DESCRIPTION_MAX}
          onChange={(e) => onChange?.({ description: e.target.value })}
          placeholder="Ej.: Un refresco o un cóctel sin alcohol a elegir."
          rows={3}
          style={{ ...textareaStyle, minHeight: 84 }}
        />
        <span style={helperStyle}>{descLen}/{MINOR_REWARD_DESCRIPTION_MAX}</span>
      </label>

      {onUseTemplate && !String(form.title || '').trim() && (
        <div>
          <button type="button" className="nv-btn nv-btn-ghost" onClick={onUseTemplate}>
            Usar propuesta sin alcohol
          </button>
        </div>
      )}

      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', color: '#cbd5e1', fontSize: 14, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={form.minorsAllowed === true}
          onChange={(e) => onChange?.({ minorsAllowed: e.target.checked })}
          style={{ marginTop: 3 }}
        />
        <span>El premio normal ya es apto para menores (por ejemplo, una entrada gratis)</span>
      </label>

      {status === 'none' && (
        <p role="note" className="nv-notice nv-notice-warn" style={{ margin: 0 }}>
          {MINORS_NO_REWARD_TEXT}
        </p>
      )}
      {status === 'minor' && form.minorsAllowed === true && (
        <p style={{ ...helperStyle, margin: 0 }}>
          Con las dos opciones, los menores recibirán el premio para menores.
        </p>
      )}
    </div>
  );
}

'use client';

// Campos del premio para menores de 18 de un nivel de promociones.
//   value: { title, description, minorsAllowed } (ver lib/minorRewards.js)
//   onChange(changes): cambios parciales
//   onUseTemplate: si se pasa y no hay título, muestra «Usar propuesta sin alcohol»
//   draft: propuesta sin guardar (en la lista de niveles): se marca con borde y etiqueta
import { Badge, Button, Input, Textarea } from '@/components/ui';
import {
  MINOR_REWARD_TITLE_MAX,
  MINOR_REWARD_DESCRIPTION_MAX,
  MINOR_REWARD_HELP,
  minorRewardStatus,
} from '@/lib/minorRewards';

export default function MinorRewardFields({ idPrefix = 'minor', value, onChange, error = '', draft = false, onUseTemplate }) {
  const form = value || { title: '', description: '', minorsAllowed: false };
  const status = minorRewardStatus(form);
  const titleLen = String(form.title || '').length;
  const descLen = String(form.description || '').length;

  return (
    <div className={`nv-minor${draft ? ' is-draft' : ''}${error ? ' is-error' : ''}`}>
      {draft && (
        <div className="nv-minor-head">
          <strong>Premio para menores de 18</strong>
          <Badge tone="info">Propuesta sin guardar</Badge>
        </div>
      )}

      <p className="nv-hint" style={{ margin: 0 }}>{MINOR_REWARD_HELP}.</p>

      {error && <p role="alert" className="nv-field-error" style={{ margin: 0 }}>{error}</p>}

      <Input
        id={`${idPrefix}-title`}
        label="Premio para menores"
        value={form.title}
        maxLength={MINOR_REWARD_TITLE_MAX}
        onChange={(e) => onChange?.({ title: e.target.value })}
        placeholder="Ej.: Refresco o mocktail gratis"
        hint={`${titleLen}/${MINOR_REWARD_TITLE_MAX}`}
      />
      <Textarea
        id={`${idPrefix}-description`}
        label="Descripción (opcional)"
        value={form.description}
        maxLength={MINOR_REWARD_DESCRIPTION_MAX}
        onChange={(e) => onChange?.({ description: e.target.value })}
        placeholder="Ej.: Un refresco o un cóctel sin alcohol a elegir."
        rows={3}
        hint={`${descLen}/${MINOR_REWARD_DESCRIPTION_MAX}`}
      />

      {onUseTemplate && !String(form.title || '').trim() && (
        <div>
          <Button variant="secondary" size="sm" onClick={onUseTemplate}>Usar propuesta sin alcohol</Button>
        </div>
      )}

      <label className="nv-check">
        <input
          type="checkbox"
          checked={form.minorsAllowed === true}
          onChange={(e) => onChange?.({ minorsAllowed: e.target.checked })}
        />
        <span>El premio normal ya es apto para menores (por ejemplo, una entrada gratis)</span>
      </label>

      {status === 'none' && !error && (
        <p role="note" className="nv-notice nv-notice-warn" style={{ margin: 0 }}>
          Falta el premio para menores: rellénalo o marca la casilla. Sin él, el nivel no se puede guardar activo.
        </p>
      )}
      {status === 'minor' && form.minorsAllowed === true && (
        <p className="nv-hint" style={{ margin: 0 }}>Con las dos opciones, los menores recibirán el premio para menores.</p>
      )}
    </div>
  );
}

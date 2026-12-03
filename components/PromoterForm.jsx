'use client';

// Alta y edición de un promotor.
//   <PromoterForm mode="create" onSaved={(p) => ...} />
//   <PromoterForm mode="edit" initial={promoter} onSaved={(p) => ...} />
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Switch from '@/components/Switch';
import { toast, confirmDialog } from '@/components/Toast';
import useUnsavedChangesGuard from '@/lib/useUnsavedChangesGuard';
import { createPromoter, updatePromoter } from '@/lib/promotersApi';
import {
  PAYOUT_OPTIONS,
  NAME_MAX,
  PHONE_MAX,
  NOTES_MAX,
  promoterToForm,
  sanitizeCodeInput,
  validatePromoterForm,
  serializePromoterForm,
} from '@/lib/promoterUtils';

// Error del backend -> campo del formulario en el que se muestra
const FIELD_OF_ERROR = {
  invalid_name: 'name',
  invalid_phone: 'phone',
  invalid_code: 'code',
  code_taken: 'code',
  code_locked: 'code',
  invalid_payout_type: 'payoutType',
  invalid_payout_amount: 'payoutAmount',
  invalid_notes: 'notes',
};

export const DEACTIVATE_CONFIRM = (name) => ({
  title: `¿Desactivar a ${name || 'este promotor'}?`,
  message:
    'Su código dejará de funcionar en todos los eventos: nadie más podrá apuntarse con él. Las personas ya apuntadas conservan su plaza y sus cifras se mantienen. Puedes reactivarlo cuando quieras.',
  confirmText: 'Desactivar',
  danger: true,
});

export const REACTIVATE_CONFIRM = (name) => ({
  title: `¿Reactivar a ${name || 'este promotor'}?`,
  message: 'Su código volverá a funcionar en los eventos con lista en los que esté habilitado.',
  confirmText: 'Reactivar',
});

function FieldError({ id, children }) {
  if (!children) return null;
  return (
    <div id={id} role="alert" style={{ color: '#fda4af', fontSize: 13, fontWeight: 700, marginTop: 6, lineHeight: 1.45 }}>
      {children}
    </div>
  );
}

function Help({ children }) {
  return <div className="nv-small nv-muted" style={{ marginTop: 6 }}>{children}</div>;
}

export default function PromoterForm({ mode = 'create', initial = null, onSaved }) {
  const router = useRouter();
  const isEdit = mode === 'edit';

  const initialForm = useMemo(() => promoterToForm(isEdit ? initial : null), [isEdit, initial]);
  const [form, setForm] = useState(initialForm);
  const [baseline, setBaseline] = useState(initialForm);
  const [original, setOriginal] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const confirmLeave = useUnsavedChangesGuard(dirty && !saving);

  const payoutOption = PAYOUT_OPTIONS.find((o) => o.value === form.payoutType) || PAYOUT_OPTIONS[3];

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: '' }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    const v = validatePromoterForm(form, { mode });
    setErrors(v);
    if (Object.keys(v).length) {
      setFormError('Revisa los campos marcados.');
      return;
    }

    // Desactivar desde el formulario: misma confirmación que en el listado
    if (isEdit && baseline.active && !form.active) {
      const ok = await confirmDialog(DEACTIVATE_CONFIRM(form.name.trim()));
      if (!ok) return;
    }

    setSaving(true);
    try {
      const body = serializePromoterForm(form, { mode, original });
      const saved = isEdit
        ? await updatePromoter(original?._id || original?.id, body)
        : await createPromoter(body);
      const next = promoterToForm(saved);
      setForm(next);
      setBaseline(next);
      setOriginal(saved);
      setErrors({});
      toast.success(isEdit ? 'Cambios guardados.' : `Promotor creado con el código ${saved?.code || ''}.`);
      onSaved?.(saved);
    } catch (err) {
      const field = FIELD_OF_ERROR[err?.code];
      if (field) setErrors((x) => ({ ...x, [field]: err.message }));
      setFormError(err?.message || 'No se ha podido guardar.');
      toast.error(err?.message || 'No se ha podido guardar.');
    } finally {
      setSaving(false);
    }
  }

  async function onBack() {
    if (await confirmLeave()) router.push('/promoters');
  }

  return (
    <form onSubmit={handleSubmit} noValidate style={{ display: 'grid', gap: 18 }}>
      {formError && <div role="alert" className="nv-notice nv-notice-error">{formError}</div>}

      <section className="nv-card" style={{ display: 'grid', gap: 16 }}>
        <div>
          <h2 className="nv-h3">Datos del promotor</h2>
          <p className="nv-small nv-muted" style={{ margin: '6px 0 0' }}>
            El código es lo que escribe la gente al apuntarse a sus listas.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 14 }}>
          <div className="nv-field">
            <label className="nv-label" htmlFor="pf-name">Nombre <span style={{ color: 'var(--nv-accent)' }}>*</span></label>
            <input
              id="pf-name"
              className="nv-input"
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              maxLength={NAME_MAX}
              placeholder="p.ej. Marc García"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'pf-name-err' : undefined}
              autoComplete="off"
            />
            <FieldError id="pf-name-err">{errors.name}</FieldError>
          </div>

          <div className="nv-field">
            <label className="nv-label" htmlFor="pf-phone">Teléfono</label>
            <input
              id="pf-phone"
              className="nv-input"
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={(e) => set('phone', e.target.value)}
              maxLength={PHONE_MAX}
              placeholder="+34 600 000 000"
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? 'pf-phone-err' : undefined}
              autoComplete="off"
            />
            <FieldError id="pf-phone-err">{errors.phone}</FieldError>
            {!errors.phone && <Help>Con el prefijo del país, para enviarle el enlace por WhatsApp.</Help>}
          </div>

          <div className="nv-field">
            <label className="nv-label" htmlFor="pf-code">Código{isEdit && <span style={{ color: 'var(--nv-accent)' }}> *</span>}</label>
            <input
              id="pf-code"
              className="nv-input nv-mono"
              value={form.code}
              onChange={(e) => set('code', sanitizeCodeInput(e.target.value))}
              maxLength={16}
              placeholder={isEdit ? '' : 'p.ej. MARC'}
              aria-invalid={!!errors.code}
              aria-describedby={errors.code ? 'pf-code-err' : 'pf-code-help'}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
            <FieldError id="pf-code-err">{errors.code}</FieldError>
            {!errors.code && (
              <div id="pf-code-help">
                <Help>
                  {isEdit
                    ? 'De 3 a 16 letras o números. Si ya tiene entradas de lista, no se puede cambiar. Su enlace no cambia aunque cambies el código.'
                    : 'De 3 a 16 letras o números. Si lo dejas vacío se genera automáticamente.'}
                </Help>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="nv-card" style={{ display: 'grid', gap: 16 }}>
        <div>
          <h2 className="nv-h3">Modalidad de pago</h2>
          <p className="nv-small nv-muted" style={{ margin: '6px 0 0' }}>
            Sirve para calcular cuánto le debes después de cada noche. NightVibe no le paga: solo hace la cuenta.
          </p>
        </div>

        <div role="radiogroup" aria-label="Modalidad de pago" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10 }}>
          {PAYOUT_OPTIONS.map((opt) => {
            const checked = form.payoutType === opt.value;
            return (
              <label
                key={opt.value}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '12px 14px',
                  borderRadius: 'var(--nv-r-sm)',
                  border: `1px solid ${checked ? 'var(--nv-accent-border)' : 'var(--nv-border-strong)'}`,
                  background: checked ? 'var(--nv-accent-soft)' : 'rgba(255,255,255,0.03)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                <input
                  type="radio"
                  name="payoutType"
                  value={opt.value}
                  checked={checked}
                  onChange={() => set('payoutType', opt.value)}
                  style={{ marginTop: 3, accentColor: 'var(--nv-accent)' }}
                />
                <span style={{ display: 'grid', gap: 4 }}>
                  <span style={{ fontWeight: 800 }}>{opt.label}</span>
                  <span className="nv-muted" style={{ fontSize: 13, lineHeight: 1.45 }}>{opt.help}</span>
                </span>
              </label>
            );
          })}
        </div>
        <FieldError>{errors.payoutType}</FieldError>

        {form.payoutType !== 'none' && (
          <div className="nv-field" style={{ maxWidth: 260 }}>
            <label className="nv-label" htmlFor="pf-amount">
              {form.payoutType === 'percent' ? 'Porcentaje (%)' : 'Importe (€)'} <span style={{ color: 'var(--nv-accent)' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="pf-amount"
                className="nv-input"
                type="text"
                inputMode="decimal"
                value={form.payoutAmount}
                onChange={(e) => set('payoutAmount', e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder={form.payoutType === 'percent' ? '10' : form.payoutType === 'per_scan' ? '2' : '50'}
                aria-invalid={!!errors.payoutAmount}
                aria-describedby={errors.payoutAmount ? 'pf-amount-err' : undefined}
                style={{ paddingRight: 40 }}
              />
              <span aria-hidden="true" className="nv-muted" style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', fontWeight: 800 }}>
                {payoutOption.unit}
              </span>
            </div>
            <FieldError id="pf-amount-err">{errors.payoutAmount}</FieldError>
          </div>
        )}
      </section>

      <section className="nv-card" style={{ display: 'grid', gap: 16 }}>
        <div className="nv-field">
          <label className="nv-label" htmlFor="pf-notes">Notas</label>
          <textarea
            id="pf-notes"
            className="nv-textarea"
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            maxLength={NOTES_MAX}
            rows={4}
            placeholder="Solo las ve tu club: acuerdos, cuenta para pagarle, etc."
            aria-invalid={!!errors.notes}
          />
          <FieldError>{errors.notes}</FieldError>
          <Help>{form.notes.length}/{NOTES_MAX}</Help>
        </div>

        <div>
          <Switch checked={form.active} onChange={(v) => set('active', v)} label={form.active ? 'Activo' : 'Inactivo'} />
          <Help>
            {form.active
              ? 'Su código funciona en los eventos con lista en los que esté habilitado.'
              : 'Inactivo: su código no funciona en ningún evento.'}
          </Help>
        </div>
      </section>

      <div className="nv-row" style={{ justifyContent: 'flex-end' }}>
        {dirty && <span className="nv-badge nv-badge-warn">Cambios sin guardar</span>}
        <button type="button" className="nv-btn nv-btn-ghost" onClick={onBack} disabled={saving}>
          Volver
        </button>
        <button type="submit" className="nv-btn nv-btn-primary" disabled={saving || (isEdit && !dirty)}>
          {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear promotor'}
        </button>
      </div>
    </form>
  );
}

'use client';
// Diálogo «Nuevo promotor»: solo el nombre. Envía lo mismo que el formulario
// de alta con el resto de campos sin tocar (código automático, sin pago, activo).
import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '@/components/ui';
import { createPromoter } from '@/lib/promotersApi';
import { NAME_MAX, promoterToForm, serializePromoterForm, validatePromoterForm } from '@/lib/promoterUtils';

export default function NewPromoterDialog({ open, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setName('');
    setError('');
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  async function submit(e) {
    e.preventDefault();
    const form = { ...promoterToForm(null), name };
    const errors = validatePromoterForm(form, { mode: 'create' });
    if (errors.name) { setError(errors.name); return; }
    setSaving(true);
    setError('');
    try {
      const saved = await createPromoter(serializePromoterForm(form, { mode: 'create' }));
      onCreated?.(saved);
    } catch (err) {
      setError(err?.message || 'No se ha podido crear el promotor.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="nv-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="new-promoter-title" onClick={() => !saving && onClose?.()}>
      <form className="nv-confirm nv-dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <div>
          <h2 className="nv-h3" id="new-promoter-title">Nuevo promotor</h2>
          <p className="nv-small nv-muted" style={{ margin: '6px 0 0' }}>
            Tendrá su código y su enlace al momento. El pago y el resto de datos los puedes cambiar en su ficha.
          </p>
        </div>
        <Input
          ref={inputRef}
          label="Nombre del promotor"
          value={name}
          onChange={(e) => { setName(e.target.value); setError(''); }}
          maxLength={NAME_MAX}
          placeholder="Ej.: Marc García"
          autoComplete="off"
          error={error || undefined}
          required
        />
        <div className="nv-confirm-actions">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="submit" loading={saving}>{saving ? 'Creando…' : 'Crear promotor'}</Button>
        </div>
      </form>
    </div>
  );
}
